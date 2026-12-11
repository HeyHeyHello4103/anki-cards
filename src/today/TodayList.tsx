import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { dayKey, studyDayStart } from '../lib/dates';
import { errText } from '../lib/errText';
import { loadSetsData } from '../kakoset/data';
import type { Item, KSet } from '../kakoset/logic';
import { watchSets } from '../kakoset/store';
import { watchDoc } from '../machigai/store';
import type { MDoc } from '../machigai/logic';
import {
  cardRows,
  EMPTY_DAY,
  FREE_MAX,
  homeDigest,
  kakoCandidates,
  kakoId,
  kakoOverview,
  kakoProgress,
  kyotsuCandidates,
  kyotsuEntry,
  kyotsuProgress,
  machigaiRow,
  matchKako,
  matchKyotsu,
  newEntryId,
  newOfferCode,
  offerLeft,
  offerSig,
  type CardReport,
  type CardRow,
  type CardSource,
  type DayList,
  type Entry,
  type KakoCandidate,
  type KyotsuSum,
  type Offer,
} from './logic';
import { saveDay, saveDigest, saveOfferAuto, saveOfferCode, watchDay, watchKyotsuSum, watchOffer, watchOfferCode, watchReports } from './store';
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
  /** 外す（自動の暗記カードは今日だけ外す） */
  remove: () => void;
  removeLabel: string;
};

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
  const now = useNow();
  const day = dayKey(now);
  const dayStart = studyDayStart(now);

  const [list, setList] = useState<DayList>(EMPTY_DAY);
  const [reports, setReports] = useState<Partial<Record<CardSource, CardReport | null>>>({});
  const [sets, setSets] = useState<KSet[]>([]);
  const [byId, setById] = useState<Map<string, Item> | null>(null);
  const [mdoc, setMdoc] = useState<MDoc | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(readOpen);
  const [text, setText] = useState('');
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [auto, setAuto] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [copied, setCopied] = useState(false);
  const [kyotsu, setKyotsu] = useState<KyotsuSum | null>(null);

  useEffect(() => {
    setList(EMPTY_DAY);
    return watchDay(uid, day, setList, (e) => setError(errText(e)));
  }, [uid, day]);
  useEffect(() => watchReports(uid, (src, r) => setReports((cur) => ({ ...cur, [src]: r }))), [uid]);
  useEffect(() => watchSets(uid, setSets, () => {}), [uid]);
  useEffect(() => watchDoc(uid, setMdoc, () => {}), [uid]);
  useEffect(
    () =>
      watchOfferCode(
        uid,
        (c, a) => {
          setCode(c);
          setAuto(a);
        },
        () => setCode(null),
      ),
    [uid],
  );
  useEffect(() => watchKyotsuSum(uid, setKyotsu), [uid]);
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

  const save = (next: DayList) => {
    setList(next);
    saveDay(uid, day, next).then(
      () => setError(''),
      (e) => setError(errText(e)),
    );
  };
  const removeEntry = (id: string) => save({ ...list, items: list.items.filter((e) => e.id !== id) });
  const addEntries = (es: Entry[]) => {
    const have = new Set(list.items.map((e) => e.id));
    const fresh = es.filter((e) => !have.has(e.id));
    if (fresh.length) save({ ...list, items: [...list.items, ...fresh] });
  };
  const addKako = (c: KakoCandidate) => addEntries([{ id: kakoId(c.set, c.u, c.y), k: 'kako', set: c.set, u: c.u, y: c.y, label: c.label }]);
  const hide = (key: string) => save({ ...list, hide: [...list.hide, key] });

  // 朝の案：追加すると今日の項目になる。過去問セットの年度の名前と同じなら、その年度（自動で済みが付く）
  const offerItems = offerLeft(offer, day, list.off);
  // 過去問セットの年度に合わせるため、セットの中身を読むまで追加を待つ
  const offerReady = !hasSets || !!byId;
  const takeOffer = (ts: string[]) => {
    if (!offer) return;
    const sig = offerSig(offer);
    const prev = list.off.sig === sig ? list.off.took : [];
    const have = new Set(list.items.map((e) => e.id));
    const fresh: Entry[] = [];
    for (const t of ts) {
      const k = byId ? matchKako(t, sets, byId) : null;
      const kt = k ? null : matchKyotsu(t, kyotsu);
      const e: Entry = k
        ? { id: kakoId(k.set, k.u, k.y), k: 'kako', set: k.set, u: k.u, y: k.y, label: k.label }
        : kt
          ? kyotsuEntry(kt)
          : { id: newEntryId(), k: 'free', t, done: false };
      if (have.has(e.id)) continue;
      have.add(e.id);
      fresh.push(e);
    }
    save({ ...list, items: [...list.items, ...fresh], off: { sig, took: [...new Set([...prev, ...ts])], skip: false } });
  };
  const skipOffer = () => {
    if (!offer) return;
    const sig = offerSig(offer);
    save({ ...list, off: { sig, took: list.off.sig === sig ? list.off.took : [], skip: true } });
  };
  const makeCode = () => {
    saveOfferCode(uid, newOfferCode()).then(
      () => setError(''),
      (e) => setError(errText(e)),
    );
  };
  const toggleAuto = (on: boolean) => {
    (code ? saveOfferAuto(uid, on) : on ? saveOfferCode(uid, newOfferCode(), true) : Promise.resolve()).then(
      () => setError(''),
      (e) => setError(errText(e)),
    );
  };
  const address = code ? `${uid}/${code}` : '';
  const copyAddress = () => {
    navigator.clipboard?.writeText(address).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  const unhide = (key: string) => save({ ...list, hide: list.hide.filter((h) => h !== key) });

  const setOf = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const candidates = byId ? kakoCandidates(sets, byId, list.items) : [];
  const ktCands = kyotsuCandidates(kyotsu, list.items);
  const cards: CardRow[] = [
    ...cardRows(reports, now, dayStart, list.hide),
    ...(() => {
      const r = mdoc ? machigaiRow(mdoc.cards, now, list.hide) : null;
      return r ? [r] : [];
    })(),
  ];
  const hiddenCards = [
    ...cardRows(reports, now, dayStart, []),
    ...(() => {
      const r = mdoc ? machigaiRow(mdoc.cards, now, []) : null;
      return r ? [r] : [];
    })(),
  ].filter((r) => list.hide.includes(r.key));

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
    const p = kyotsuProgress(kyotsu, e, day);
    rows.push({
      key: e.id,
      label: e.label,
      sub: `${p.done}/${p.total} ${e.u} ・ 共通テスト過去問`,
      done: p.total > 0 && p.done >= p.total,
      href: '../kyotsu-kakomon/',
      remove: () => removeEntry(e.id),
      removeLabel: '外す',
    });
  }
  for (const c of cards) {
    rows.push({
      key: c.key,
      label: c.label,
      sub: c.done ? '今日の復習は終わりました' : c.left === null ? '今日はまだ開いていません（開くと残りが出ます）' : `残り ${c.left}枚`,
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
      sub: '自分で書いた項目',
      done: e.done,
      toggle: () => save({ ...list, items: list.items.map((x) => (x.id === e.id && x.k === 'free' ? { ...x, done: !x.done } : x)) }),
      remove: () => removeEntry(e.id),
      removeLabel: '外す',
    });
  }
  const doneN = rows.filter((r) => r.done).length;

  // 毎朝の Claude が読む要約（users/{uid}/digest/{合言葉} の home）。宛先があり、セットを読み終えたら、中身が変わったときだけ書く
  const digest =
    code && (!hasSets || byId)
      ? homeDigest({
          day,
          rows: rows.map((r) => ({ label: r.label, sub: r.sub, done: r.done })),
          kako: candidates.map((c) => c.label),
          kyotsu: ktCands.map((c) => c.l),
          overview: byId ? kakoOverview(sets, byId) : [],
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
    const t = text.trim().slice(0, FREE_MAX);
    if (!t) return;
    addEntries([{ id: newEntryId(), k: 'free', t, done: false }]);
    setText('');
  };

  let body: ReactNode;
  if (!rows.length)
    body = <p className="small muted today-empty">まだありません。「追加」から今日やることを入れられます。</p>;
  else
    body = (
      <ul className="today-list">
        {rows.map((r) => (
          <li key={r.key} className={'today-row' + (r.done ? ' is-done' : '')}>
            {r.toggle ? (
              <button type="button" className="today-mark" aria-pressed={r.done} aria-label={r.done ? `${r.label}を済みから戻す` : `${r.label}を済みにする`} onClick={r.toggle}>
                {r.done && CHECK}
              </button>
            ) : (
              <span className="today-mark" role="img" aria-label={r.done ? '済み' : 'まだ'}>
                {r.done && CHECK}
              </span>
            )}
            <span className="today-text">
              <span className="today-label">{r.label}</span>
              <span className="today-sub">{r.sub}</span>
            </span>
            {r.href && !r.done && (
              <a className="today-open" href={r.href}>
                開く →
              </a>
            )}
            <button type="button" className="today-x" aria-label={`${r.label}を${r.removeLabel}`} title={r.removeLabel} onClick={r.remove}>
              ×
            </button>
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
            <span className="today-chev" aria-hidden="true">
              {open ? '▾' : '▸'}
            </span>
            今日やること
          </button>
        </h2>
        {rows.length > 0 && (
          <span className="today-count">
            {doneN}/{rows.length} 済み
          </span>
        )}
        <span className="spacer" />
        {open && (
          <button type="button" className="btn small" onClick={() => setAdding(true)}>
            ＋ 追加
          </button>
        )}
      </div>
      {error && <div className="notice error">今日やることを保存できませんでした：{error}</div>}
      {open && (
        <div id="today-body" className="today-body">
          {offerItems.length > 0 && (
            <div className="today-offer" role="group" aria-label="Claudeの案">
              <div className="today-offer-head">
                <b>Claudeの案</b>
                <span className="small">追加した分だけ入ります</span>
              </div>
              {offer?.note && <span className="small today-offer-note">{offer.note}</span>}
              {offerItems.map((t) => (
                <div key={t} className="today-offer-row">
                  <span>{t}</span>
                  <button type="button" className="btn small" disabled={!offerReady} onClick={() => takeOffer([t])}>
                    追加
                  </button>
                </div>
              ))}
              <div className="today-offer-acts">
                {offerItems.length > 1 && (
                  <button type="button" className="btn small primary" disabled={!offerReady} onClick={() => takeOffer(offerItems)}>
                    全部追加
                  </button>
                )}
                <button type="button" className="btn small" onClick={skipOffer}>
                  今日はいらない
                </button>
              </div>
            </div>
          )}
          {body}
        </div>
      )}

      {adding && (
        <div className="portal-sheet-bg" onClick={() => setAdding(false)}>
          <div className="portal-sheet today-sheet" role="dialog" aria-modal="true" aria-label="今日やることに追加" onClick={(e) => e.stopPropagation()}>
            <div className="today-sheet-head">
              <b className="portal-sheet-title">今日やることに追加</b>
              <span className="today-hint">暗記カードは、この1週間に解いたものが自動で並びます。</span>
            </div>
            {hasSets && (
              <div className="today-part">
                <span className="today-part-title">過去問セットの次の年度</span>
                {!byId ? (
                  <span className="today-hint">読み込み中…</span>
                ) : candidates.length ? (
                  <div className="today-chips">
                    {candidates.map((c) => (
                      <button key={kakoId(c.set, c.u, c.y)} type="button" className="today-chip" onClick={() => addKako(c)}>
                        <span className="today-chip-plus" aria-hidden="true">
                          ＋
                        </span>
                        {c.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="today-hint">どのセットも、次の年度はもう入っています。</span>
                )}
              </div>
            )}
            {ktCands.length > 0 && (
              <div className="today-part">
                <span className="today-part-title">共通テスト過去問の次の回</span>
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
              </div>
            )}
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
              <div className="today-free">
                <input id="today-free" type="text" value={text} maxLength={FREE_MAX} onChange={(e) => setText(e.target.value)} placeholder="例：英語の授業の予習" />
                <button type="submit" className="btn primary" disabled={!text.trim()}>
                  追加
                </button>
              </div>
              <span className="today-hint">丸を押すと済みになります。</span>
            </form>
            {hiddenCards.length > 0 && (
              <div className="today-part">
                <span className="today-part-title">今日は外した暗記カード</span>
                {hiddenCards.map((c) => (
                  <div key={c.key} className="today-hidden">
                    <span>{c.label}</span>
                    <button type="button" className="btn small" onClick={() => unhide(c.key)}>
                      戻す
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="today-part">
              <span className="today-part-title">毎朝自動でClaudeの案を受け取る</span>
              <label className="today-auto">
                <input
                  type="checkbox"
                  checked={auto}
                  disabled={code === undefined}
                  onChange={(e) => toggleAuto(e.currentTarget.checked)}
                />
                <span>{auto ? 'オン' : 'オフ'}</span>
              </label>
              <span className="today-hint">
                オンにすると、毎朝5時半ごろ、勉強ホームの管理者が使う Claude（Anthropic）に、この人の記録の要約（今日やること・候補・過去問と共通テストの進み具合）を送って案を作り、リストの上に届けます。名前とメールアドレスは送りません。オフにすると次の朝から送りません。
              </span>
            </div>
            <div className="today-part">
              <span className="today-part-title">Claudeの案の宛先</span>
              <span className="today-hint">毎朝の Claude にこの宛先を伝えると、その日の案がリストの上に届きます。</span>
              {code === undefined ? (
                <span className="today-hint">読み込み中…</span>
              ) : code ? (
                <div className="today-free">
                  <input type="text" readOnly value={address} aria-label="Claudeの案の宛先" onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" className="btn" onClick={copyAddress}>
                    {copied ? 'コピーしました' : 'コピー'}
                  </button>
                </div>
              ) : (
                <button type="button" className="btn today-make" onClick={makeCode}>
                  宛先を作る
                </button>
              )}
            </div>
            <button type="button" className="btn block" onClick={() => setAdding(false)}>
              閉じる
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
