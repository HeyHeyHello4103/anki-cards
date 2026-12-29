import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, dayKey, studyDayStart } from '../lib/dates';
import { errText } from '../lib/errText';
import { pageName } from '../lib/pageName';
import { loadSetsData } from '../kakoset/data';
import type { Item, KSet } from '../kakoset/logic';
import { watchSets } from '../kakoset/store';
import { watchDoc } from '../machigai/store';
import { todayCards, type MDoc } from '../machigai/logic';
import {
  byPriority,
  cardRows,
  deckLines,
  EMPTY_DAY,
  fmtMins,
  FREE_MAX,
  GOAL_MAX,
  historyLines,
  DAY_CAP,
  KIND_NAME,
  dayKind,
  kindLines,
  setKind,
  shortDay,
  type DayKind,
  homeDigest,
  kakoCandidates,
  kakoTried,
  kakoId,
  kakoOverview,
  kakoProgress,
  kyotsuCandidates,
  kyotsuBrowse,
  kakoBrowse,
  deckPicks,
  FREE_SUBJ,
  APPS,
  appHref,
  kyYearGroups,
  nijiCatGroups,
  kyCatGroups,
  kyotsuEntry,
  kyotsuState,
  daiText,
  isKyRedo,
  isKyOfferText,
  matchKyRedo,
  kyQuota,
  machigaiRow,
  usedDeckKeys,
  makeSnap,
  matchCardKey,
  matchKako,
  matchKyotsu,
  newEntryId,
  newOfferCode,
  offerLeft,
  decidedOff,
  sumMins,
  kyotsuLine,
  mergeRows,
  KY_LINE_LABEL,
  CARD_SOURCES,
  deckLabel,
  shownName,
  kakoPickNames,
  kakoCells,
  kakoYearOk,
  nijiTable,
  pickInRange,
  setYears,
  NO_PICK,
  pickKeys,
  pickKeyOf,
  pickAllows,
  pickChoices,
  usedPickKeys,
  pickOn as pickIsOn,
  setPick as setPickKeys,
  togglePick,
  setBases,
  TEXT_MAX,
  TEXT_NAME_MAX,
  TEXT_MEMO_MAX,
  type OfferPick,
  type PickYear,
  type CardReport,
  type CardRow,
  type CardSource,
  type DayList,
  type DigestRow,
  type Entry,
  type KakoCandidate,
  type KyotsuSum,
  type Offer,
  type RowMeta,
} from './logic';
import { ensureOfferCode, loadDays, resetPick, saveDigest, saveGoal, saveKinds, saveOfferAuto, saveOfferCode, savePick, watchGoal, watchKinds, watchKyotsuSum, watchOffer, watchOfferCode, watchReports } from './store';
import { openDay, type DayBox } from './dayBox';
import { beforeDecide } from './decide';
import './today.css';

/**
 * 勉強ホームの「今日やること」（docs/TODAY.md。本人の希望・2026-12-11）。ホームの入口の上に出す。
 * 過去問セット・暗記カード（和文英訳・古文単語330・地理・まちがいカード）は記録から自動で「済み」にし、自分で書いた項目だけ手で付ける。
 * ログインの確認が終わってから出す（Portal の sync）。リストは学習日（朝4時区切り）ごとに users/{uid}/today/{学習日}。
 */

type Row = {
  key: string;
  label: string;
  sub: string;
  done: boolean;
  /** 開くリンク（なければ出さない） */
  href?: string;
  /** 自分で書いた項目：丸を押して済みにする */
  toggle?: () => void;
  /** 外す（自動の暗記カードは今日だけ外す）。共通テストのまとめの行は共通テスト過去問演習で外すので出さない */
  remove?: () => void;
  removeLabel: string;
  /** sub を画面に出さない（要約には書く） */
  quiet?: boolean;
  /** 朝に決めた目安の分と順番（logic の RowMeta） */
  mins?: number;
  p?: number;
  /** 共通テストの項目：本人が入れる時間（分）。入れると、それに見合う大問数（解き直しは問題数）が出る */
  ky?: { mins?: number; set: (m: number | undefined) => void };
};

/** 共通テストの項目の時間を入れる欄（本人の希望・2026-12-11） */
/** 時間の欄：数字だけ残す（全角の数字も半角に） */
const digits = (v: string) => v.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, '').slice(0, 3);

function KyTime({ label, mins, onSet }: { label: string; mins?: number; onSet: (m: number | undefined) => void }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(mins ? String(mins) : '');
  if (mins && !edit)
    return (
      <button type="button" className="today-mins today-mins-btn" aria-label={`${label}の時間を変える（今は${fmtMins(mins)}）`} onClick={() => setEdit(true)}>
        {fmtMins(mins)}
      </button>
    );
  const n = Math.round(Number(v));
  const ok = Number.isFinite(n) && n >= 1 && n <= 480;
  return (
    <form
      className="today-kytime"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        onSet(n);
        setEdit(false);
      }}
    >
      <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} value={v} onChange={(e) => setV(digits(e.target.value))} placeholder="分" aria-label={`${label}に使う時間（分）`} />
      <button type="submit" className="btn small" disabled={!ok}>
        決める
      </button>
    </form>
  );
}

/** 「Claudeの案に入れてよいもの」の1つ。✓ の付いたものだけが案に出る（押すと切り替わる） */
/** 「Claudeの案に入れてよいもの」の見出し（押すと開け閉め。「今日やること」と同じしるし）。count は ✓ の数 */
function PickGroup({ title, count, open, onToggle, children }: { title: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="today-deckgroup">
      <button type="button" className="today-fold today-pickfold" aria-expanded={open} onClick={onToggle}>
        <span className={'today-chev' + (open ? '' : ' is-closed')} aria-hidden="true">
          ▽
        </span>
        <span className="today-kytag">{title}</span>
        <span className="today-count">✓ {count}</span>
      </button>
      {open && children}
    </div>
  );
}

/** 表のます（✓ の箱） */
function PickBox({ label, title, on, onClick }: { label: string; title?: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={'today-pickbox' + (on ? ' on' : '')} aria-pressed={on} aria-label={label} title={title} onClick={onClick}>
      {on ? '✓' : ''}
    </button>
  );
}

/** ✓ を付けた科目の年度の範囲（年度が2つ以上あるものだけ）。範囲のない科目は全部の年度 */
function PickYears({ rows, yr, onChange }: { rows: { k: string; label: string; years: number[] }[]; yr: PickYear[]; onChange: (k: string, a: number, b: number, years: number[]) => void }) {
  const list = rows.filter((r) => r.years.length > 1);
  if (!list.length) return null;
  return (
    <div className="today-pickyears">
      <span className="today-pickyears-head">年度</span>
      {list.map((r) => {
        const lo = r.years[0];
        const hi = r.years[r.years.length - 1];
        const cur = yr.find((x) => x.k === r.k);
        const a = cur ? Math.max(lo, cur.a) : lo;
        const b = cur ? Math.min(hi, cur.b) : hi;
        return (
          <div key={r.k} className="today-yrow">
            <span className="today-yname">{r.label}</span>
            <select value={a} aria-label={`${r.label}の年度（から）`} onChange={(e) => onChange(r.k, Number(e.target.value), Math.max(b, Number(e.target.value)), r.years)}>
              {r.years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="today-ytilde">〜</span>
            <select value={b} aria-label={`${r.label}の年度（まで）`} onChange={(e) => onChange(r.k, Math.min(a, Number(e.target.value)), Number(e.target.value), r.years)}>
              {r.years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}

/** 共通テストの表の列（解き方）。設問別と大問別は科目によってどちらか */
const KY_COLS = [['設問別', '大問別'], ['通し'], ['解き直し']];

function PickPill({ label, title, on, onClick }: { label: string; title?: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={'today-pill today-pickpill' + (on ? ' on' : '')} aria-pressed={on} title={title} onClick={onClick}>
      <span className="today-pickmark" aria-hidden="true">
        {on ? '✓' : ''}
      </span>
      {label}
    </button>
  );
}

const saveErr = (e: unknown) => '今日やることを保存できませんでした：' + errText(e);

/** 前の日までの記録を要約に入れる日数 */
const HISTORY_DAYS = 7;

const CHECK = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 60_000);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return now;
}

/* 開く・閉じるは、この端末だけに覚える（localStorage の today:open。本人の希望・2026-12-11） */
const OPEN_KEY = 'today:open';
function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) !== '0';
  } catch {
    return true;
  }
}
function keepOpen(v: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, v ? '1' : '0');
  } catch {
    /* 覚えられなくても、開け閉めはできる */
  }
}

export function TodayList({ uid }: { uid: string }) {
  /** 教材のまとまりの名前は、勉強ホームの入口の名前と同じにする（入口の名前を変えていればその名前。2026-12-17 見た目の統一） */
  const groupName = (g: string) => {
    const href = CARD_SOURCES.find((x) => x.app === g)?.href ?? (g === 'まちがいカード' ? '#/machigai' : APPS.find((x) => x.label === g)?.href);
    return href ? pageName(uid, href, g) : g;
  };
  const now = useNow();
  const day = dayKey(now);
  const dayStart = studyDayStart(now);

  const [list, setList] = useState<DayList>(EMPTY_DAY);
  /** その日の文書を保存先から読めたか（読めるまでは、行の写しを自動で書かない） */
  const [dayLoaded, setDayLoaded] = useState(false);
  const listRef = useRef(list);
  listRef.current = list;
  const [reports, setReports] = useState<Partial<Record<CardSource, CardReport | null>>>({});
  const [sets, setSets] = useState<KSet[]>([]);
  const [byId, setById] = useState<Map<string, Item> | null>(null);
  const [mdoc, setMdoc] = useState<MDoc | null>(null);
  const boxRef = useRef<DayBox | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  // 「＋ AI案の要望」：長期の目標・平日休日・Claudeの案の決まり（本人の希望・2026-12-16「＋追加の横に一個、＋AI案の要望って書いてつけてそっちに目標だとかかけるようにして」）
  const [wish, setWish] = useState(false);
  // 「＋ 追加」：共通テスト・二次試験・その他に分けて、科目から選ぶ（本人の希望・2026-12-11）
  const [addTab, setAddTab] = useState<'ky' | 'niji' | 'other'>('ky');
  const [kySel, setKySel] = useState<string | null>(null);
  const [kyCatLast, setKyCatLast] = useState<Record<string, string>>({});
  const [kyMode, setKyMode] = useState<'d' | 't'>('d');
  const [nijiSel, setNijiSel] = useState<string | null>(null);
  const [nijiCatLast, setNijiCatLast] = useState<Record<string, string>>({});
  const [freeSubj, setFreeSubj] = useState('');
  const [open, setOpen] = useState(readOpen);
  const [text, setText] = useState('');
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [auto, setAuto] = useState(true);
  /** Claudeの案に入れてよいもの（users/{uid}/home/offer の allow・free。本人の希望・2026-12-15） */
  const [allowCfg, setAllowCfg] = useState<OfferPick>(NO_PICK);
  /** その他の教材の登録・直す欄（edit は直している教材の名前。null は新しく登録） */
  const [textForm, setTextForm] = useState<{ edit: string | null; n: string; m: string } | null>(null);
  // 「Claudeの案に入れてよいもの」の見出しごとの開け閉め（本人の希望・2026-12-16「共通テストだとかもこう閉じる」）。開いている見出し
  const [pickOpen, setPickOpen] = useState<string[]>([]);
  /** 読み終えたもの（「入れてよいもの」を初めて選ぶとき、並べるものがそろってから選べるように） */
  const [loaded, setLoaded] = useState<Record<string, true>>({});
  const mark = (k: string) => setLoaded((o) => (o[k] ? o : { ...o, [k]: true }));
  const [offer, setOffer] = useState<Offer | null>(null);
  const [kyotsu, setKyotsu] = useState<KyotsuSum | null>(null);
  /** 朝の案の行ごとの ○（やる）・×（やらない）。全部選ぶと決められる */
  const [pick, setPick] = useState<Record<string, boolean>>({});
  // 案の共通テストの行に本人が入れる時間（分）。「決める」で項目の時間になる
  const [kyMins, setKyMins] = useState<Record<string, string>>({});
  const [goal, setGoal] = useState<string | undefined>(undefined);
  const [goalText, setGoalText] = useState('');
  /** 最後に読んだ要望（書きかけかどうかを見分ける） */
  const goalRef = useRef('');
  const [goalSaved, setGoalSaved] = useState(false);
  const [kinds, setKinds] = useState<Record<string, DayKind> | undefined>(undefined);
  const [history, setHistory] = useState<{ day: string; rows: DigestRow[] }[]>([]);

  useEffect(() => {
    setList(EMPTY_DAY);
    setDayLoaded(false);
    const box = openDay(uid, day, {
      list: (d, sure) => {
        setList(d);
        setDayLoaded(sure);
      },
      readError: (e) => setError('今日やることを読み込めませんでした：' + errText(e)),
      saveError: (e) => setError(saveErr(e)),
      saved: () => setError(''),
    });
    boxRef.current = box;
    return () => {
      boxRef.current = null;
      box.close();
    };
  }, [uid, day]);
  // 窓は Esc でも閉じる（ほかの窓と同じ。日本語を変換している途中の Esc は除く）
  useEffect(() => {
    if (!adding && !wish) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      setAdding(false);
      setWish(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [adding, wish]);
  useEffect(() => setLoaded({}), [uid]);
  useEffect(
    () =>
      watchReports(uid, (src, r) => {
        setReports((cur) => ({ ...cur, [src]: r }));
        mark('r:' + src);
      }),
    [uid],
  );
  useEffect(
    () =>
      watchSets(
        uid,
        (ss) => {
          setSets(ss);
          mark('sets');
        },
        () => mark('sets'),
      ),
    [uid],
  );
  useEffect(
    () =>
      watchDoc(
        uid,
        (d) => {
          setMdoc(d);
          mark('mdoc');
        },
        () => mark('mdoc'),
      ),
    [uid],
  );
  useEffect(
    () =>
      watchOfferCode(
        uid,
        (c, a, pk) => {
          setCode(c);
          setAuto(a);
          setAllowCfg(pk);
        },
        () => setCode(null),
      ),
    [uid],
  );
  // 宛先（合言葉）がまだなければ作る（2026-12-12〜。前の日にログインした人には毎朝の案が届くので、その宛先と要約のため）。1回だけ試す
  const codeTried = useRef('');
  useEffect(() => {
    if (code !== null || codeTried.current === uid) return;
    codeTried.current = uid;
    ensureOfferCode(uid, newOfferCode).catch(() => {});
  }, [uid, code]);
  useEffect(
    () =>
      watchKyotsuSum(uid, (k) => {
        setKyotsu(k);
        mark('ky');
      }),
    [uid],
  );
  useEffect(
    () =>
      watchGoal(uid, (t) => {
        // 書きかけがあれば、ほかの端末の保存が届いても消さない
        const was = goalRef.current.trim();
        goalRef.current = t;
        setGoal(t);
        setGoalText((cur) => (cur.trim() === was || cur.trim() === t.trim() ? t : cur));
      }),
    [uid],
  );
  useEffect(() => watchKinds(uid, setKinds), [uid]);
  // 前の日までの今日やること（その日の行の写し）。日が変わったときに1回だけ読む
  useEffect(() => {
    let alive = true;
    loadDays(uid, addDays(day, -HISTORY_DAYS), day).then(
      (ds) => alive && setHistory(ds.map((d) => ({ day: d.day, rows: d.list.snap.map((r) => ({ label: r.l, sub: '', done: r.d, mins: r.m, p: r.p })) }))),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [uid, day]);
  useEffect(() => {
    setOffer(null);
    if (!code) return;
    return watchOffer(uid, code, setOffer);
  }, [uid, code]);
  // 年度・大問は羅針盤の一覧（暗号化）から読む。セットがなければ読まない
  const hasSets = sets.length > 0;
  useEffect(() => {
    if (!hasSets || byId) return;
    let alive = true;
    loadSetsData(uid).then(
      (d) => alive && setById(new Map(d.items.map((it) => [it.id, it]))),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [uid, hasSets, byId]);

  /** from（ふだんは今の画面のリスト）から next へ、変えた所だけを保存する。画面にはすぐ出る（src/today/dayBox.ts） */
  const save = (next: DayList, from: DayList = list) => boxRef.current?.save(from, next);
  const removeEntry = (id: string) => {
    const meta = { ...list.meta };
    delete meta[id];
    save({ ...list, items: list.items.filter((e) => e.id !== id), meta });
  };
  const addEntries = (es: Entry[]) => {
    const have = new Set(list.items.map((e) => e.id));
    const fresh = es.filter((e) => !have.has(e.id));
    if (fresh.length) save({ ...list, items: [...list.items, ...fresh] });
  };
  const addKako = (c: KakoCandidate) => addEntries([{ id: kakoId(c.set, c.u, c.y), k: 'kako', set: c.set, u: c.u, y: c.y, label: c.label }]);
  const hide = (key: string) => save({ ...list, hide: [...list.hide, key] });

  // 朝の案：追加すると今日の項目になる。過去問セットの年度の名前と同じなら、その年度（自動で済みが付く）
  const offerAll = offerLeft(offer, day, list.off);
  // 「Claudeの案に入れてよいもの」に選んでいない教材の案は出さない（選んだのが案の届いた後でも、その場で外す。外した案は○×に数えない。2026-12-15）
  // 年度の範囲（2026-12-16）の外の年度の案も出さない
  const pickSet = allowCfg.allow !== null || !allowCfg.free || allowCfg.yr.length > 0;
  const kakoNames = byId ? kakoPickNames(sets, byId) : [];
  const km = pickKeys({
    decks: CARD_SOURCES.flatMap(({ src, short }) => Object.values(reports[src]?.decks ?? {}).map((d) => deckLabel(src, short, d.n))),
    bases: setBases(sets),
    sum: kyotsu,
    texts: allowCfg.texts.map((t) => t.n),
    cells: kakoCells(kakoNames),
  });
  const pickOk = (t: string) => {
    const k = pickKeyOf(t, km);
    return pickAllows(allowCfg, k, km.bases) && pickInRange(allowCfg, k, t, km);
  };
  const offerItems = pickSet ? offerAll.filter(pickOk) : offerAll;
  const offerHidden = offerAll.length - offerItems.length;
  // 過去問セットの年度に合わせるため、セットの中身を読むまで追加を待つ
  const offerReady = !hasSets || !!byId;
  const toggleAuto = (on: boolean) => {
    (code ? saveOfferAuto(uid, on) : on ? saveOfferCode(uid, newOfferCode(), true) : saveOfferAuto(uid, false)).then(
      () => setError(''),
      (e) => setError(saveErr(e)),
    );
  };
  const unhide = (key: string) => save({ ...list, hide: list.hide.filter((h) => h !== key) });

  const setOf = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const candidates = byId ? kakoCandidates(sets, byId, list.items) : [];
  const ktCands = kyotsuCandidates(kyotsu, list.items);
  const kyB = kyotsuBrowse(kyotsu, list.items);
  const kyCur = kyB.find((b) => b.s === kySel) ?? kyB.find((b) => b.pick.length) ?? kyB[0];
  const kyModeCur = kyCur?.modes.find((m) => m.g === kyMode) ?? kyCur?.modes[0];
  const kyCats = kyCatGroups(kyB);
  const kyCatCur = kyCats.find((g) => g.subs.some((x) => x.s === kyCur?.s));
  const pickKySubj = (s: string) => {
    setKySel(s);
    const g = kyCats.find((v) => v.subs.some((x) => x.s === s));
    if (g) setKyCatLast((o) => ({ ...o, [g.c]: s }));
  };
  const nijiB = byId ? kakoBrowse(sets, byId, list.items) : [];
  const nijiCur = nijiB.find((b) => b.subj === nijiSel) ?? nijiB[0];
  const nijiCats = nijiCatGroups(nijiB);
  const nijiCatCur = nijiCats.find((g) => g.subs.some((x) => x.s === nijiCur?.subj));
  const pickNijiSubj = (s: string) => {
    setNijiSel(s);
    const g = nijiCats.find((v) => v.subs.some((x) => x.s === s));
    if (g) setNijiCatLast((o) => ({ ...o, [g.c]: s }));
  };
  // まちがいカードを一度でも解いたか（最後に解いた時刻と、今日の復習の数）
  const machigaiUse = (() => {
    const ms = mdoc ? Object.values(mdoc.cards).filter((c) => !c.bad) : [];
    const last = Math.max(0, ...ms.map((c) => c.s?.lr ?? 0));
    return last > 0 ? { last, left: mdoc ? todayCards(mdoc.cards, mdoc.lim, now).list.length : 0 } : null;
  })();
  // 「Claudeの案に入れてよいもの」に並べるもの（まだ使っていない教材も。2026-12-16）。並べるものがそろうまでは選べない（初めて選ぶとき、そろっていないものを外さないため）
  const pickReady =
    code !== undefined && !!loaded.sets && !!loaded.mdoc && !!loaded.ky && CARD_SOURCES.every(({ src }) => loaded['r:' + src]) && (!hasSets || !!byId);
  const choices = pickChoices({
    sum: kyotsu,
    decks: CARD_SOURCES.flatMap(({ src, short, app }) =>
      Object.values(reports[src]?.decks ?? {})
        .sort((a, b) => b.last - a.last)
        .map((d) => ({ group: app, label: deckLabel(src, short, d.n), used: d.last > 0 })),
    ),
    machigai: mdoc && (machigaiUse || Object.keys(mdoc.cards).length > 0) ? { used: !!machigaiUse } : null,
    niji: kakoNames,
  });
  const usedKeys = usedPickKeys(choices, allowCfg.texts);
  const keepPick = (next: Partial<OfferPick>) =>
    savePick(uid, { ...allowCfg, ...next }).then(
      () => setError(''),
      (e) => setError(saveErr(e)),
    );
  const flipPick = (key: string) => keepPick({ allow: togglePick(allowCfg, usedKeys, key) });
  const putKeys = (keys: string[], on: boolean) => keepPick({ allow: setPickKeys(allowCfg, usedKeys, keys, on) });
  const putYears = (k: string, a: number, b: number, years: number[]) => keepPick({ yr: setYears(allowCfg, k, a, b, years) });
  const flipGroup = (g: string) => setPickOpen((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]));
  const flipFree = () => keepPick({ free: !allowCfg.free });
  // 登録した教材：名前とメモ。登録したものは ✓ を付けて入れる（名前を変えたら ✓ も移す）
  const putText = (old: string | null, n: string, m: string) => {
    const name = n.replace(/\s+/g, ' ').trim().slice(0, TEXT_NAME_MAX);
    if (!name) return;
    const texts = old === null ? [...allowCfg.texts.filter((t) => t.n !== name), { n: name, m: m.trim().slice(0, TEXT_MEMO_MAX) }] : allowCfg.texts.map((t) => (t.n === old ? { n: name, m: m.trim().slice(0, TEXT_MEMO_MAX) } : t));
    const allow = allowCfg.allow ? [...allowCfg.allow.filter((k) => k !== old && k !== name), name] : null;
    keepPick({ texts, allow });
  };
  const dropText = (n: string) => keepPick({ texts: allowCfg.texts.filter((t) => t.n !== n), allow: allowCfg.allow ? allowCfg.allow.filter((k) => k !== n) : null });
  const pickBack = () =>
    resetPick(uid).then(
      () => setError(''),
      (e) => setError(saveErr(e)),
    );
  const isAllowed = (key: string) => pickIsOn(allowCfg, usedKeys, key);
  const kyAdded = choices.ky.filter((sj) => sj.cells.some((c) => isAllowed(c.key)));
  const niji = nijiTable(choices.niji);
  const nijiOn = choices.niji.filter((c) => c.items.some((x) => isAllowed(x.key)));
  const showDeck = (key: string) => save({ ...list, show: [...list.show.filter((k) => k !== key), key], hide: list.hide.filter((h) => h !== key) });
  const cards: CardRow[] = [
    ...cardRows(reports, now, dayStart, list.hide, list.show),
    ...(() => {
      const r = mdoc ? machigaiRow(mdoc.cards, now, list.hide, list.show, mdoc.lim) : null;
      return r ? [r] : [];
    })(),
  ];

  const rows: Row[] = [];
  for (const e of list.items) {
    if (e.k !== 'kako') continue;
    const set = setOf.get(e.set);
    const p = set && byId ? kakoProgress(set, byId, e, day) : null;
    rows.push({
      key: e.id,
      label: e.label,
      sub: !set ? 'セットが見つかりません' : p ? `${p.done}/${p.total} 大問 ・ 過去問セット` : '過去問セット',
      done: !!p && p.total > 0 && p.done === p.total,
      href: set ? `#/sets/${encodeURIComponent(set.id)}` : undefined,
      remove: () => removeEntry(e.id),
      removeLabel: '外す',
    });
  }
  for (const e of list.items) {
    if (e.k !== 'kyotsu') continue;
    const st = kyotsuState(kyotsu, e, day);
    const redo = isKyRedo(e.key);
    const what = redo ? '問題数' : '大問数';
    const setMins = (m: number | undefined) =>
      save({
        ...list,
        items: list.items.map((x) => {
          if (x.id !== e.id || x.k !== 'kyotsu') return x;
          const y = { ...x };
          delete y.mins;
          return m ? { ...y, mins: m } : y;
        }),
      });
    rows.push({
      key: e.id,
      label: e.label,
      sub: st.plan
        ? redo
          ? `今日の解き直しの上から${st.need}${e.u} ・ 今日 ${st.done}/${st.need} ${e.u}`
          : `${daiText(st.plan)}（${st.need}大問）・ 今日 ${st.done}/${st.need} 大問`
        : e.mins && st.noDs
          ? `共通テスト過去問演習を一度開くと${what}が出ます ・ ${st.done}/${st.total} ${e.u}`
          : `時間を入れると${what}が出ます ・ ${st.done}/${st.total} ${e.u}`,
      done: st.isDone,
      href: '../kyotsu-kakomon/',
      remove: () => removeEntry(e.id),
      removeLabel: '外す',
      ky: { mins: e.mins, set: setMins },
    });
  }
  for (const c of cards) {
    rows.push({
      key: c.key,
      label: c.label,
      sub: c.done ? '今日の復習は終わりました' : c.left === null ? '今日はまだ開いていません' : `残り ${c.left}枚`,
      done: c.done,
      href: c.href,
      remove: () => hide(c.key),
      removeLabel: '今日は外す',
    });
  }
  for (const e of list.items) {
    if (e.k !== 'free') continue;
    rows.push({
      key: e.id,
      label: e.t,
      sub: e.a ? '丸を押すと済みになります' : '自分で書いた項目',
      // 「自分で書いた項目」は毎朝の Claude に渡す要約にだけ書き、画面には出さない（2026-12-21 説明文の点検）
      quiet: !e.a,
      done: e.done,
      href: appHref(e.a),
      toggle: () => save({ ...list, items: list.items.map((x) => (x.id === e.id && x.k === 'free' ? { ...x, done: !x.done } : x)) }),
      remove: () => removeEntry(e.id),
      removeLabel: '外す',
    });
  }
  for (const r of rows) {
    const m: RowMeta | undefined = list.meta[r.key];
    // 共通テストの項目は、本人が入れた時間（朝の案の目安は使わない）
    r.mins = r.ky ? r.ky.mins : m?.m;
    r.p = m?.p;
  }
  const sorted = byPriority(rows, list.meta);
  // 画面では共通テストの項目を1行にまとめる（ノルマと時間は共通テスト過去問演習で。本人の希望・2026-12-13）。要約・写しは sorted のまま1つずつ
  const shown = mergeRows(sorted, (r) => !!r.ky, (ky) => {
    const g = kyotsuLine(ky);
    return { key: 'kyotsu-line', label: KY_LINE_LABEL, sub: g.sub, done: g.allDone, href: '../kyotsu-kakomon/', mins: g.mins, p: g.p, removeLabel: '' };
  });
  const doneN = shown.filter((r) => r.done).length;
  const sum = sumMins(rows);
  const kind = dayKind(day, kinds ?? {});
  const cap = DAY_CAP[kind];
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i));

  // 朝の案を決める：印を付けた案を、案の順（優先度の順）に今日の項目にし、目安と順番を付ける。決めたらその日は変えない
  // 案に出た暗記カードは、この1週間に解いていないデッキでも（一度でも解いていれば）その行にする
  // 2026-12-16〜 まだ解いていないデッキも、本人が「入れてよいもの」に選べば案に出るので、全部のデッキを当てる
  const allCards = [
    ...cardRows(reports, now, dayStart, [], [...usedDeckKeys(reports), ...CARD_SOURCES.flatMap(({ src }) => Object.keys(reports[src]?.decks ?? {}).map((dk) => `${src}:${dk}`))]),
    ...(() => {
      const r = mdoc ? machigaiRow(mdoc.cards, now, [], machigaiUse ? ['machigai'] : [], mdoc.lim) : null;
      return r ? [r] : [];
    })(),
  ];
  const shownCards = new Set(cards.map((c) => c.key));
  // 共通テストの回・解き直しは、案に目安を出さず、本人がその場で時間を入れる（○×は中身で選ぶ。入れた時間に見合うノルマが出る）
  const isKyOffer = (t: string) => isKyOfferText(t, kyotsu);
  const kyItemOf = (t: string) => matchKyotsu(t, kyotsu) ?? matchKyRedo(t, kyotsu);
  const kyIn = (t: string) => {
    const n = Math.round(Number(kyMins[t]));
    return Number.isFinite(n) && n >= 1 && n <= 480 ? n : undefined;
  };
  const offerMins = (t: string) => {
    if (isKyOffer(t)) return kyIn(t) ?? null;
    const i = offer ? offer.items.indexOf(t) : -1;
    return i >= 0 ? (offer?.mins[i] ?? null) : null;
  };
  const picked = offerItems.filter((t) => pick[t] === true);
  const allPicked = offerItems.every((t) => pick[t] !== undefined);
  const pickedMins = picked.reduce((a, t) => a + (offerMins(t) ?? 0), 0);
  const decideOffer = () => {
    if (!offer) return;
    // 共通テスト側で先に答えた案の○×も残し、順番は○にした案全部を案の順に 1, 2, 3…
    const declined = offerItems.filter((t) => pick[t] === false);
    const dec = decidedOff(offer, list.off, picked, declined);
    const pOf = (t: string) => dec.order.indexOf(t) + 1;
    // 選び直しで○から×にした案は、前に入れた項目を外す（同じ行になる別の案を○にしていれば残す）
    const rowKey = (t: string) => {
      const card = matchCardKey(t, allCards);
      if (card) return card;
      const in0 = list.items.find((x) => (x.k === 'free' ? x.t : x.label) === t);
      if (in0) return in0.id;
      const k = byId ? matchKako(t, sets, byId) : null;
      if (k) return kakoId(k.set, k.u, k.y);
      const kt = kyItemOf(t);
      return kt ? kyotsuEntry(kt).id : '';
    };
    const keep = picked.map(rowKey);
    const from = beforeDecide(
      list,
      declined.filter((t) => list.off.took.includes(t)).map(rowKey).filter((k) => k && !keep.includes(k)),
    );
    const have = new Set(from.items.map((e) => e.id));
    const fresh: Entry[] = [];
    const meta: Record<string, RowMeta> = { ...from.meta };
    let hideList = from.hide;
    let showList = from.show;
    let items = from.items;
    picked.forEach((t, i) => {
      const p = pOf(t);
      const km = isKyOffer(t) ? kyIn(t) : undefined;
      let isKy = false;
      const cardKey = matchCardKey(t, allCards);
      let key: string;
      if (cardKey) {
        key = cardKey;
        hideList = hideList.filter((h) => h !== cardKey);
        if (!shownCards.has(cardKey) && !showList.includes(cardKey)) showList = [...showList, cardKey];
      } else {
        const k = byId ? matchKako(t, sets, byId) : null;
        const kt = k ? null : kyItemOf(t);
        isKy = !!kt;
        // 選び直したときは、同じ文の「自分で書く」項目をもう一度入れない
        const sameFree = !k && !kt ? from.items.find((x) => x.k === 'free' && x.t === t) : undefined;
        const e: Entry = k
          ? { id: kakoId(k.set, k.u, k.y), k: 'kako', set: k.set, u: k.u, y: k.y, label: k.label }
          : kt
            ? km
              ? { ...kyotsuEntry(kt), mins: km }
              : kyotsuEntry(kt)
            : (sameFree ?? (() => {
                // 東大リスニングなど残りを数えない教材の名前なら、その教材を開ける項目にする
                const app = APPS.find((a) => a.label === t.trim());
                return { id: newEntryId() + i, k: 'free' as const, t, done: false, ...(app ? { a: app.key } : {}) };
              })());
        key = e.id;
        if (!have.has(e.id)) {
          have.add(e.id);
          fresh.push(e);
        } else if (kt && km) {
          // もう入っている共通テストの項目は、案で入れた時間に入れ替える
          items = items.map((x) => (x.id === e.id && x.k === 'kyotsu' ? { ...x, mins: km } : x));
        }
      }
      // 共通テストの項目の時間は項目の mins に持つ（目安の印は付けない）。自由な文の共テの行は、入れた時間を目安にする
      const m = isKyOffer(t) ? (isKy ? undefined : km) : offerMins(t);
      meta[key] = m ? { m, p } : { p };
    });
    // 共通テスト側で○にした案（共テの回・解き直しか、共テの文の自分で書く項目）の順番も付け直す
    for (const t of dec.before) {
      const kt = kyItemOf(t);
      const id = kt ? kyotsuEntry(kt).id : list.items.find((x) => x.k === 'free' && x.t === t)?.id;
      if (id && list.meta[id]) meta[id] = { ...meta[id], p: pOf(t) };
    }
    save({ ...list, items: [...items, ...fresh], hide: hideList, show: showList, meta, off: dec.off });
    setPick({});
    setKyMins({});
  };

  // 「今日はもう決めた」を取り消して、今日届いている案をもう一度出す（Claude は呼ばない）
  const reopenOffer = () => {
    save({ ...list, off: { ...list.off, sig: '', fix: false, skip: false } });
    setPick({});
    setWish(false);
  };

  // その日の行の写し（次の日からの要約で使う）。中身が変わったときだけ書く
  const snap = makeSnap(sorted);
  const snapKey = JSON.stringify(snap);
  const savedSnapKey = JSON.stringify(list.snap);
  useEffect(() => {
    if (!dayLoaded || snapKey === savedSnapKey) return;
    const id = window.setTimeout(() => {
      // 待つ間にほかの変更が入っていても、最新の中身に写しだけを足す
      const cur = listRef.current;
      if (JSON.stringify(cur.snap) !== snapKey) save({ ...cur, snap: JSON.parse(snapKey) }, cur);
    }, 3000);
    return () => clearTimeout(id);
    // save は毎回作り直されるが、from を渡しているので中身は変わらない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayLoaded, snapKey, savedSnapKey]);

  // 毎朝の Claude が読む要約（users/{uid}/digest/{合言葉} の home）。宛先があり、セットを読み終えたら、中身が変わったときだけ書く。
  // 過去問セットの候補は解いた記録のあるセットだけ、暗記カードは一度でも解いたデッキだけ（本人の希望・2026-12-12「履歴に一回も出てないようなやつは入れない」）
  const tried = byId ? kakoTried(sets, byId) : new Set<string>();
  const digest =
    code && (!hasSets || byId) && goal !== undefined && kinds !== undefined
      ? homeDigest({
          day,
          rows: sorted.map((r) => ({ label: r.label, sub: r.sub, done: r.done, mins: r.mins, p: r.p })),
          // 解いていないセットも、本人が「入れてよいもの」に選んでいれば候補に入れる（2026-12-16）
          kako: (allowCfg.yr.length && byId ? kakoCandidates(sets, byId, list.items, kakoYearOk(allowCfg, km, byId)) : candidates)
            .filter((c) => tried.has(`${c.set}:${c.u}`) || (!!allowCfg.allow && pickAllows(allowCfg, c.label.replace(/\s*\d{4}$/, ''), km.bases)))
            .map((c) => c.label),
          kyotsu: ktCands.filter((c) => pickInRange(allowCfg, pickKeyOf(c.l, km), c.l, km)).map((c) => c.l),
          overview: byId ? kakoOverview(sets, byId) : [],
          goal,
          history: historyLines(history),
          kinds: kindLines(day, kinds),
          decks: deckLines(reports, dayStart, dayKey, machigaiUse),
        })
      : '';
  useEffect(() => {
    if (!code || !digest) return;
    const key = `today:digest:${uid}`;
    let last = '';
    try {
      last = sessionStorage.getItem(key) || '';
    } catch {
      /* 覚えられなければ毎回書く */
    }
    if (last === digest) return;
    const id = window.setTimeout(() => {
      saveDigest(uid, code, day, digest).then(
        () => {
          try {
            sessionStorage.setItem(key, digest);
          } catch {
            /* 次も書くだけ */
          }
        },
        () => {},
      );
    }, 3000);
    return () => clearTimeout(id);
  }, [uid, code, day, digest]);

  const addFree = () => {
    const body = text.trim();
    if (!body) return;
    const t = (freeSubj && !body.startsWith(freeSubj) ? `${freeSubj} ${body}` : body).slice(0, FREE_MAX);
    addEntries([{ id: newEntryId(), k: 'free', t, done: false }]);
    setText('');
  };

  let body: ReactNode;
  if (!rows.length)
    body = <p className="small muted today-empty">まだありません。「追加」から今日やることを入れられます。</p>;
  else
    body = (
      <ul className="today-list">
        {shown.map((r) => (
          <li key={r.key} className={'today-row' + (r.done ? ' is-done' : '')}>
            {r.toggle ? (
              <button type="button" className="today-mark" aria-pressed={r.done} aria-label={r.done ? `${shownName(r.label)}を済みから戻す` : `${shownName(r.label)}を済みにする`} onClick={r.toggle}>
                {r.done && CHECK}
              </button>
            ) : (
              <span className="today-mark" role="img" aria-label={r.done ? '済み' : 'まだ'}>
                {r.done && CHECK}
              </span>
            )}
            <span className="today-text">
              <span className="today-label">
                {r.p !== undefined && (
                  <span className="today-num" aria-label={`${r.p}番目`}>
                    {r.p}
                  </span>
                )}
                {shownName(r.label)}
              </span>
              {!r.quiet && <span className="today-sub">{r.sub}</span>}
            </span>
            {r.ky && !r.done ? (
              <KyTime key={`${r.key}:${r.ky.mins ?? ''}`} label={r.label} mins={r.ky.mins} onSet={r.ky.set} />
            ) : (
              r.mins !== undefined && <span className="today-mins">{fmtMins(r.mins)}</span>
            )}
            {r.href && !r.done && (
              <a className="today-open" href={r.href}>
                開く →
              </a>
            )}
            {r.remove ? (
              <button type="button" className="today-x" aria-label={`${shownName(r.label)}を${r.removeLabel}`} title={r.removeLabel} onClick={r.remove}>
                ×
              </button>
            ) : (
              <span className="today-x" aria-hidden="true" />
            )}
          </li>
        ))}
      </ul>
    );

  return (
    <section className="today" aria-label="今日やること">
      <div className="today-head">
        <h2>
          <button
            type="button"
            className="today-fold"
            aria-expanded={open}
            aria-controls="today-body"
            title={open ? '閉じる' : '開く'}
            onClick={() => {
              setOpen(!open);
              keepOpen(!open);
            }}
          >
            {/* 開閉のしるし：開いているとき ▽、閉じているとき ▷（▽を回す）。本人の希望・2026-12-12 */}
            <span className={'today-chev' + (open ? '' : ' is-closed')} aria-hidden="true">
              ▽
            </span>
            今日やること
          </button>
        </h2>
        {rows.length > 0 && (
          <span className="today-count">
            {doneN}/{shown.length} 済み
          </span>
        )}
        <span className="spacer" />
        {open && (
          <span className="today-head-acts">
            <button type="button" className="btn small" onClick={() => setAdding(true)}>
              ＋ 追加
            </button>
            <button type="button" className="btn small" onClick={() => setWish(true)}>
              ＋ AI案の要望
            </button>
          </span>
        )}
      </div>
      {error && <div className="notice error">{error}</div>}
      {open && (
        <div id="today-body" className="today-body">
          {offerItems.length > 0 && (
            <div className="today-offer" role="group" aria-label="AI案">
              <b className="today-offer-title">AI案</b>
              <ol className="today-plan">
                {offerItems.map((t, i) => {
                  const v = pick[t];
                  const ky = isKyOffer(t);
                  const m = ky ? null : offerMins(t);
                  const kit = ky ? kyItemOf(t) : null;
                  const km = ky ? kyIn(t) : undefined;
                  const quota = kit && km ? kyQuota(kyotsu, kit, km, day) : null;
                  return (
                    <li key={t} className={'today-plan-row' + (v === false ? ' is-off' : '')}>
                      <span className="today-num">{i + 1}</span>
                      <span className="today-plan-text">
                        {shownName(t)}
                        {ky && v !== false && (
                          <span className="today-plan-ky">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={3}
                              value={kyMins[t] ?? ''}
                              onChange={(ev) => setKyMins({ ...kyMins, [t]: digits(ev.target.value) })}
                              placeholder="分"
                              aria-label={`${shownName(t)}に使う時間（分）`}
                            />
                            <span className="today-plan-quota">
                              {!km ? '時間を入れるとノルマが出ます' : quota ? `今日のノルマ ${quota}` : kit ? '共通テスト過去問演習を一度開くとノルマが出ます' : `${fmtMins(km)}（時間で区切ります）`}
                            </span>
                          </span>
                        )}
                      </span>
                      {m ? <span className="today-mins">{fmtMins(m)}</span> : null}
                      <span className="today-ox" role="group" aria-label={shownName(t)}>
                        <button type="button" className={'today-o' + (v === true ? ' on' : '')} aria-pressed={v === true} aria-label="やる" onClick={() => setPick({ ...pick, [t]: true })}>
                          ○
                        </button>
                        <button type="button" className={'today-x2' + (v === false ? ' on' : '')} aria-pressed={v === false} aria-label="やらない" onClick={() => setPick({ ...pick, [t]: false })}>
                          ×
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div className="today-offer-acts">
                <span className={'today-plan-sum' + (pickedMins > cap ? ' is-over' : '')}>
                  合計 <b>{fmtMins(pickedMins)}</b>／{KIND_NAME[kind]} {fmtMins(cap)}
                </span>
                <button type="button" className="btn small primary" disabled={!offerReady || !allPicked} onClick={decideOffer}>
                  決める
                </button>
              </div>
              {/* 「案に入れてよいものを選ぶ」のリンクは消した（本人の希望・2026-12-17。「＋ AI案の要望」から開ける） */}
              {offerHidden > 0 && <div className="today-offer-foot">入れてよいものに選んでいない案（{offerHidden}つ）は出していません。</div>}
            </div>
          )}
          {body}
          {sum.counted > 0 && (
            <div className="today-sum" aria-label="目安">
              <div className={sum.total > cap ? 'is-over' : undefined}>
                <span className="today-sum-k">合計</span>
                <b>{fmtMins(sum.total)}</b>
              </div>
              <div>
                <span className="today-sum-k">残り</span>
                <b>{fmtMins(sum.left)}</b>
              </div>
            </div>
          )}
        </div>
      )}

      {adding && (
        <div className="portal-sheet-bg" onClick={() => setAdding(false)}>
          <div className="portal-sheet today-sheet" role="dialog" aria-modal="true" aria-label="今日やることに追加" onClick={(e) => e.stopPropagation()}>
            <div className="today-sheet-head">
              <b className="portal-sheet-title">今日やることに追加</b>
            </div>
            <div className="today-seg today-tabs" role="tablist" aria-label="追加する種類">
              {(
                [
                  ['ky', '共通テスト'],
                  ['niji', '二次試験'],
                  ['other', 'その他'],
                ] as const
              ).map(([v, l]) => (
                <button key={v} type="button" role="tab" aria-selected={addTab === v} className={addTab === v ? 'on' : ''} onClick={() => setAddTab(v)}>
                  {l}
                </button>
              ))}
            </div>
            {addTab === 'ky' && (
              <div className="today-part">
                {!kyB.length ? (
                  <>
                    {ktCands.length > 0 && (
                      <div className="today-chips">
                        {ktCands.map((c) => (
                          <button key={c.k} type="button" className="today-chip" onClick={() => addEntries([kyotsuEntry(c)])}>
                            <span className="today-chip-plus" aria-hidden="true">
                              ＋
                            </span>
                            {c.l}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="today-hint">共通テスト過去問演習を一度開くと選べます。</span>
                  </>
                ) : (
                  <>
                    <span className="today-part-title">科目</span>
                    <div className="today-chips">
                      {kyCats.map((g) => (
                        <button
                          key={g.c}
                          type="button"
                          className={'today-pill' + (kyCatCur === g ? ' on' : '')}
                          aria-pressed={kyCatCur === g}
                          onClick={() => kyCatCur !== g && pickKySubj(g.subs.some((x) => x.s === kyCatLast[g.c]) ? kyCatLast[g.c] : g.subs[0].s)}
                        >
                          {g.n}
                        </button>
                      ))}
                    </div>
                    {kyCatCur && kyCatCur.subs.length > 1 && (
                      <div className="today-chips">
                        {kyCatCur.subs.map((x) => (
                          <button key={x.s} type="button" className={'today-pill' + (kyCur?.s === x.s ? ' on' : '')} aria-pressed={kyCur?.s === x.s} onClick={() => pickKySubj(x.s)}>
                            {x.n}
                          </button>
                        ))}
                      </div>
                    )}
                    {kyCur && kyCur.pick.length > 0 && (
                      <>
                        <span className="today-part-title">おすすめ</span>
                        <div className="today-chips">
                          {kyCur.pick.map((c) => (
                            <button key={c.k} type="button" className="today-chip" onClick={() => addEntries([kyotsuEntry(c)])}>
                              <span className="today-chip-plus" aria-hidden="true">
                                ＋
                              </span>
                              {c.g === 'r' ? '解き直し' : `次の回 ${c.e ?? c.l}${c.g === 't' ? '（通し）' : ''}`}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {kyCur && kyCur.modes.length > 0 && (
                      <>
                        <div className="today-yearhead">
                          <span className="today-part-title">年度から選ぶ</span>
                          {kyCur.modes.length > 1 && (
                            <span className="today-seg">
                              {kyCur.modes.map((m) => (
                                <button key={m.g} type="button" className={kyModeCur?.g === m.g ? 'on' : ''} aria-pressed={kyModeCur?.g === m.g} onClick={() => setKyMode(m.g)}>
                                  {m.tag}
                                </button>
                              ))}
                            </span>
                          )}
                        </div>
                        {kyYearGroups(kyModeCur?.list ?? []).map((grp) => (
                          <div key={grp.tag} className="today-kygroup">
                            <span className="today-kytag">{grp.tag}</span>
                            <div className="today-years is-ky">
                              {grp.cells.map(({ it, year, sub }) => (
                                <button
                                  key={it.k}
                                  type="button"
                                  className={'today-year' + (it.w === 2 ? ' done' : '')}
                                  disabled={it.have}
                                  aria-label={[it.e ?? it.l, it.have ? '入っています' : it.c ? '次の回' : it.w === 2 ? '解いた' : it.w === 1 ? '途中' : ''].filter(Boolean).join(' ・ ')}
                                  onClick={() => addEntries([kyotsuEntry(it)])}
                                >
                                  <span>{year}</span>
                                  {sub && <small>{sub}</small>}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
            {addTab === 'niji' && (
              <div className="today-part">
                {!hasSets ? (
                  <span className="today-hint">過去問セットを作ると選べます。</span>
                ) : !byId ? (
                  <span className="today-hint">読み込み中…</span>
                ) : (
                  <>
                    <span className="today-part-title">科目</span>
                    <div className="today-chips">
                      {nijiCats.map((g) => (
                        <button
                          key={g.c}
                          type="button"
                          className={'today-pill' + (nijiCatCur === g ? ' on' : '')}
                          aria-pressed={nijiCatCur === g}
                          onClick={() => nijiCatCur !== g && pickNijiSubj(g.subs.some((x) => x.s === nijiCatLast[g.c]) ? nijiCatLast[g.c] : g.subs[0].s)}
                        >
                          {g.n}
                        </button>
                      ))}
                    </div>
                    {nijiCatCur && nijiCatCur.subs.length > 1 && (
                      <div className="today-chips">
                        {nijiCatCur.subs.map((x) => (
                          <button key={x.s} type="button" className={'today-pill' + (nijiCur?.subj === x.s ? ' on' : '')} aria-pressed={nijiCur?.subj === x.s} onClick={() => pickNijiSubj(x.s)}>
                            {x.n}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="today-part-title">年度から選ぶ</span>
                    {nijiCur?.groups.map((g) => (
                      <div key={g.set + g.u} className="today-kygroup">
                        <span className="today-kytag">{g.title}</span>
                        {/* 共テと同じ細い年度ボタン。状態の文字は出さず、入っている年度は薄くして選べない（本人の希望・2026-12-12） */}
                        <div className="today-years is-ky">
                          {g.years.map((yr) => (
                            <button
                              key={yr.y}
                              type="button"
                              className={'today-year' + (yr.state === 'done' ? ' done' : '')}
                              disabled={yr.have}
                              aria-label={[yr.label, yr.have ? '入っています' : yr.next ? '次の年度' : yr.state === 'done' ? '解いた' : yr.state === 'part' ? '途中' : ''].filter(Boolean).join(' ・ ')}
                              onClick={() => addKako({ set: g.set, u: g.u, y: yr.y, label: yr.label })}
                            >
                              <span>{yr.y}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
            {addTab === 'other' && (
              <>
                {(() => {
                  const ds = deckPicks(reports, now, dayStart, list.hide, list.show);
                  if (mdoc) ds.push({ key: 'machigai', label: 'まちがいカード', group: 'まちがいカード', href: '#/machigai', state: cards.some((c) => c.key === 'machigai') ? 'on' : list.hide.includes('machigai') ? 'hidden' : 'off' });
                  for (const a of APPS) ds.push({ key: 'app:' + a.key, label: a.label, group: a.label, href: a.href, state: list.items.some((x) => x.k === 'free' && x.a === a.key) ? 'on' : 'off' });
                  const groups = [...new Set(ds.map((d) => d.group))];
                  const pickDeck = (d: (typeof ds)[number]) => {
                    if (d.key.startsWith('app:')) {
                      const a = APPS.find((x) => 'app:' + x.key === d.key);
                      if (a) addEntries([{ id: newEntryId(), k: 'free', t: a.label, done: false, a: a.key }]);
                    } else if (d.state === 'hidden') unhide(d.key);
                    else showDeck(d.key);
                  };
                  return (
                    <div className="today-part">
                      <span className="today-part-title">勉強ホームの教材</span>
                      {groups.map((gname) => (
                        <div key={gname} className="today-deckgroup">
                          <span className="today-hint">{groupName(gname)}</span>
                          <div className="today-chips">
                            {ds
                              .filter((d) => d.group === gname)
                              .map((d) =>
                                d.state === 'on' ? (
                                  <span key={d.key} className="today-chip off">
                                    {d.label}
                                    <small>入っています</small>
                                  </span>
                                ) : (
                                  <button key={d.key} type="button" className="today-chip" onClick={() => pickDeck(d)}>
                                    <span className="today-chip-plus" aria-hidden="true">
                                      ＋
                                    </span>
                                    {d.label}
                                  </button>
                                ),
                              )}
                          </div>
                        </div>
                      ))}
                      <span className="today-hint">暗記カードのページを開くと、その教材も並びます。</span>
                    </div>
                  );
                })()}
                <form
                  className="today-part"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addFree();
                  }}
                >
                  <label className="today-part-title" htmlFor="today-free">
                    自分で書く
                  </label>
                  <div className="today-chips">
                    {FREE_SUBJ.map((sj) => (
                      <button key={sj} type="button" className={'today-pill' + (freeSubj === sj ? ' on' : '')} aria-pressed={freeSubj === sj} onClick={() => setFreeSubj(freeSubj === sj ? '' : sj)}>
                        {sj}
                      </button>
                    ))}
                  </div>
                  <div className="today-free">
                    <input id="today-free" type="text" value={text} maxLength={FREE_MAX} onChange={(e) => setText(e.target.value)} placeholder={freeSubj ? `例：${freeSubj}の授業の予習` : '例：英語の授業の予習'} />
                    <button type="submit" className="btn primary" disabled={!text.trim()}>
                      追加
                    </button>
                  </div>
                </form>
              </>
            )}
            <button type="button" className="btn block" onClick={() => setAdding(false)}>
              閉じる
            </button>
          </div>
        </div>
      )}
      {wish && (
        <div className="portal-sheet-bg" onClick={() => setWish(false)}>
          <div className="portal-sheet today-sheet" role="dialog" aria-modal="true" aria-label="AI案の要望" onClick={(e) => e.stopPropagation()}>
            <div className="today-sheet-head">
              <b className="portal-sheet-title">AI案の要望</b>
            </div>
            <form
              className="today-part"
              onSubmit={(e) => {
                e.preventDefault();
                saveGoal(uid, goalText).then(
                  () => {
                    setError('');
                    setGoalSaved(true);
                  },
                  (err) => setError(saveErr(err)),
                );
              }}
            >
              <label className="today-part-title" htmlFor="today-goal">
                要望
              </label>
              <textarea
                id="today-goal"
                className="today-goal"
                rows={4}
                value={goalText}
                maxLength={GOAL_MAX}
                onChange={(e) => {
                  setGoalText(e.target.value);
                  setGoalSaved(false);
                }}
                placeholder="例：化学の有機を12月末までに仕上げたい。英作文は毎日1題。数学は多めに。"
              />
              <div className="today-goal-acts">
                <button type="submit" className="btn" disabled={goal === undefined || goalText.trim() === (goal ?? '').trim()}>
                  {goalSaved ? '保存しました' : '保存'}
                </button>
              </div>
            </form>
            <div className="today-part" id="today-pick" role="group" aria-label="AI案に入れてよいもの">
              <span className="today-part-title">AI案に入れてよいもの</span>
              <span className="today-hint">✓ のものだけAI案に出ます。</span>
              {!pickReady ? (
                <span className="today-hint">読み込み中…</span>
              ) : (
                <>
                  <PickGroup title="共通テスト" count={kyAdded.length} open={pickOpen.includes('ky')} onToggle={() => flipGroup('ky')}>
                    {!choices.ky.length ? (
                      <span className="today-hint">共通テスト過去問演習を一度開くと選べます。</span>
                    ) : (
                      <>
                        <table className="today-picktable">
                          <thead>
                            <tr>
                              <th scope="col" aria-label="科目" />
                              <th scope="col">
                                設問別
                                <br />
                                大問別
                              </th>
                              <th scope="col">通し</th>
                              <th scope="col">解き直し</th>
                            </tr>
                          </thead>
                          <tbody>
                            {choices.ky.map((sj) => (
                              <tr key={sj.s} className={kyAdded.includes(sj) ? 'on' : undefined}>
                                <th scope="row">{sj.n}</th>
                                {KY_COLS.map((col) => {
                                  const c = sj.cells.find((x) => col.includes(x.label));
                                  return <td key={col[0]}>{c ? <PickBox label={`${sj.n} ${c.label}`} title={c.key} on={isAllowed(c.key)} onClick={() => flipPick(c.key)} /> : '－'}</td>;
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <PickYears rows={kyAdded.map((sj) => ({ k: `共テ ${sj.n}`, label: sj.n, years: sj.years }))} yr={allowCfg.yr} onChange={putYears} />
                      </>
                    )}
                  </PickGroup>
                  {choices.niji.length > 0 && (
                    <PickGroup title="二次試験（過去問セット）" count={nijiOn.length} open={pickOpen.includes('niji')} onToggle={() => flipGroup('niji')}>
                      <table className="today-picktable">
                        <thead>
                          <tr>
                            <th scope="col" aria-label="大学" />
                            {niji.subjs.map((sb) => (
                              <th key={sb} scope="col">
                                {sb}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {niji.univs.map((u) => (
                            <tr key={u} className={nijiOn.some((c) => c.u === u) ? 'on' : undefined}>
                              <th scope="row">{u}</th>
                              {niji.subjs.map((sb) => {
                                const c = choices.niji.find((x) => x.u === u && x.s === sb);
                                const keys = c ? c.items.map((x) => x.key) : [];
                                const on = keys.some(isAllowed);
                                return <td key={sb}>{c ? <PickBox label={`${u} ${sb}`} title={keys.join('・')} on={on} onClick={() => putKeys(keys, !on)} /> : '－'}</td>;
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <PickYears rows={nijiOn.map((c) => ({ k: `${c.u} ${c.s}`, label: `${c.u} ${c.s}`, years: c.years }))} yr={allowCfg.yr} onChange={putYears} />
                    </PickGroup>
                  )}
                  {choices.cards.map((g) => (
                    <PickGroup key={g.group} title={groupName(g.group)} count={g.items.filter((x) => isAllowed(x.key)).length} open={pickOpen.includes(g.group)} onToggle={() => flipGroup(g.group)}>
                      <div className="today-chips">
                        {g.items.map((x) => (
                          <PickPill key={x.key} label={shownName(x.label)} on={isAllowed(x.key)} onClick={() => flipPick(x.key)} />
                        ))}
                      </div>
                    </PickGroup>
                  ))}
                  <PickGroup title="その他（問題集・参考書など）" count={allowCfg.texts.filter((t) => isAllowed(t.n)).length} open={pickOpen.includes('texts')} onToggle={() => flipGroup('texts')}>
                    {allowCfg.texts.map((t) =>
                      textForm?.edit === t.n ? null : (
                        <div key={t.n} className="today-textrow">
                          <PickPill label={t.n} on={isAllowed(t.n)} onClick={() => flipPick(t.n)} />
                          <button type="button" className="today-textmemo" onClick={() => setTextForm({ edit: t.n, n: t.n, m: t.m })}>
                            {t.m || 'メモを書く'}
                          </button>
                          <button type="button" className="today-x" aria-label={`${t.n}を消す`} title="消す" onClick={() => dropText(t.n)}>
                            ×
                          </button>
                        </div>
                      ),
                    )}
                    {textForm ? (
                      <form
                        className="today-textform"
                        onSubmit={(e) => {
                          e.preventDefault();
                          putText(textForm.edit, textForm.n, textForm.m);
                          setTextForm(null);
                        }}
                      >
                        <input type="text" value={textForm.n} maxLength={TEXT_NAME_MAX} onChange={(e) => setTextForm({ ...textForm, n: e.target.value })} placeholder="名前（例：青チャート 数学IA）" aria-label="教材の名前" />
                        <textarea className="today-goal" rows={2} value={textForm.m} maxLength={TEXT_MEMO_MAX} onChange={(e) => setTextForm({ ...textForm, m: e.target.value })} placeholder="メモ（例：例題を1日10題。今は2章）" aria-label="メモ" />
                        <div className="today-goal-acts">
                          <button type="button" className="btn small" onClick={() => setTextForm(null)}>
                            やめる
                          </button>
                          <button type="submit" className="btn small primary" disabled={!textForm.n.trim()}>
                            {textForm.edit === null ? '登録' : '保存'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      allowCfg.texts.length < TEXT_MAX && (
                        <button type="button" className="btn small today-make" onClick={() => setTextForm({ edit: null, n: '', m: '' })}>
                          ＋ 教材を登録
                        </button>
                      )
                    )}
                  </PickGroup>
                  <div className="today-chips">
                    <PickPill label="教材でない項目（目標から考えたもの）" on={allowCfg.free} onClick={flipFree} />
                  </div>
                  {pickSet && (
                    <button type="button" className="btn small today-make" onClick={pickBack}>
                      初めに戻す
                    </button>
                  )}
                </>
              )}
            </div>
            <div className="today-part" role="group" aria-label="平日・休日">
              <span className="today-part-title">平日・休日</span>
              {week.map((d, i) => {
                const k = dayKind(d, kinds ?? {});
                return (
                  <div key={d} className="today-kind">
                    <span>{i === 0 ? '今日' : shortDay(d)}</span>
                    <span className="today-seg">
                      {(['w', 'h'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={k === v ? 'on' : ''}
                          aria-pressed={k === v}
                          disabled={kinds === undefined}
                          onClick={() =>
                            k !== v &&
                            saveKinds(uid, kinds ?? {}, setKind(kinds ?? {}, d, v, day)).then(
                              () => setError(''),
                              (err) => setError(saveErr(err)),
                            )
                          }
                        >
                          {KIND_NAME[v]}
                        </button>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
            {list.off.fix && offer && offer.day === day && (
              <div className="today-part">
                <span className="today-part-title">AI案を選び直す</span>
                <div>
                  <button type="button" className="btn small" onClick={reopenOffer}>
                    今日の案をもう一度出す
                  </button>
                </div>
                <span className="today-hint">今日はもう決めてあります。押すと選び直せます。</span>
              </div>
            )}
            <div className="today-part">
              <span className="today-part-title">毎朝自動でAI案を受け取る</span>
              <label className="today-auto">
                <input
                  type="checkbox"
                  checked={auto}
                  disabled={code === undefined}
                  onChange={(e) => toggleAuto(e.currentTarget.checked)}
                />
                <span>{auto ? 'オン' : 'オフ'}</span>
              </label>
              <span className="today-hint">前の日に使った日は、毎朝5時すぎに届きます。名前とメールは送りません。</span>
            </div>
            {/* 「AI案の宛先」の欄は外した（宛先は自動で作られ、伝えなくても毎朝届くため。2026-12-21 説明文の点検） */}
            <button type="button" className="btn block" onClick={() => setWish(false)}>
              閉じる
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
