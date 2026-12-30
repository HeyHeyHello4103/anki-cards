import 'katex/dist/katex.min.css';
import './kakoset.css';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { go, useRoute } from '../lib/router';
import { DeleteButton } from '../components/DeleteButton';
import { HomeLink } from '../components/HomeLink';
import { errText } from '../lib/errText';
import { pageName } from '../lib/pageName';
import { imageUrl, loadEntry, loadSetsData } from './data';
import { isBooklet, isPageOnly, panesOf, splitBooklet, type Entry, type Fig, type Pane, type QView, type Tab } from './format';
import { parseImport, planImport, type ImportPlan, type ImportRec } from './importRecs';
import { useRefPanel } from './RefPanel';
import { InkArea, inkOn, InkTools, useInk, useOtherInk } from './Ink';
import type { Stroke } from './ink';
import { bookletPid, keepsOldWidth } from './inkStore';
import { fitPages, measurePage, type PageFit, type PageSize } from './pageFit';
import { figItems, useFigWin } from './FigWin';
import { addKanbunCss } from '../lib/kanbun';
import { openZoomFrom } from '../lib/zoom';
import {
  daiLabel,
  daiList,
  defaultFull,
  fmtScore,
  fullOf,
  kokugoNote,
  fmtTime,
  colLabelOf,
  gridOf,
  latest,
  matches,
  mergeCond,
  renamedAfterAdd,
  autoName,
  fixedName,
  newMatches,
  rowTotal,
  firstRec,
  shade,
  subjectsFor,
  inTable,
  inkNo,
  skipAfterAdd,
  ruiByYear,
  ruiGroups,
  unsavedRuiFrom,
  summary,
  today,
  univList,
  questionsFor,
  scoreFromMarks,
  nextUnmarked,
  validScore,
  WEAK_RATIO,
  yearBounds,
  type Attempt,
  type Cond,
  type Item,
  type KSet,
  type Mark,
  type RuiGroup,
  type SetsData,
} from './logic';
import {
  addToSet,
  createSet,
  deleteSet,
  importSubject,
  renameSet,
  addAttempt,
  saveAttempts,
  saveRuiFrom,
  setRedo,
  skipNew,
  watchSet,
  watchSets,
} from './store';

// 国語の漢文（訓点つきの縦書き）の CSS。羅針盤と同じ（src/lib/kanbun.ts）
addKanbunCss();

/**
 * 過去問セット（#/sets。docs/KAKOSET.md）。受験の羅針盤の問題から、範囲を選んで自分の演習セットを作り、点数を記録する。
 *   #/sets            … セットの一覧
 *   #/sets/new        … セットを作る
 *   #/sets/import     … 演習記録（claude.ai）のコードから記録を取り込む
 *   #/sets/check      … 問題用紙の点検（管理者だけ。入口は置かない）
 *   #/sets/{id}       … 演習記録の表（「過去問｜類題」の切り替えの「過去問」）
 *   #/sets/{id}/rui   … 類題（元の大問ごとの一覧。表には入れない。本人の希望・2026-12-17）
 *   #/sets/{id}/p/{問題の id} … 問題を解く
 */

const PageCheck = lazy(() => import('./PageCheck'));

type Loaded = { data: SetsData; byId: Map<string, Item> };

function useSetsData(uid: string): { loaded: Loaded | null; error: string } {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    loadSetsData(uid).then(
      (data) => alive && setLoaded({ data, byId: new Map(data.items.map((it) => [it.id, it])) }),
      (e: Error) => alive && setError(errText(e)),
    );
    return () => {
      alive = false;
    };
  }, [uid]);
  return { loaded, error };
}

function useSets(uid: string) {
  const [sets, setSets] = useState<KSet[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => watchSets(uid, setSets, (e) => setError(errText(e))), [uid]);
  return { sets, error };
}

function useSet(uid: string, id: string) {
  const [set, setSet] = useState<KSet | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => watchSet(uid, id, setSet, (e) => setError(errText(e))), [uid, id]);
  return { set, error };
}

/** 書き込みの失敗を知らせる（電波がないときは端末に保存され、あとで送られるので失敗にはならない） */
function report(p: Promise<unknown>) {
  p.catch((e: Error) => alert('保存できませんでした：' + errText(e)));
}

const Spinner = () => <div className="spinner" aria-label="読み込み中" />;

const itemName = (it: Item) => `${it.u} ${it.y} ${it.lab}`;
const ratioClass = (p: number, full: number) => (p >= full * 0.8 ? 'hi' : p >= full * WEAK_RATIO ? 'mid' : 'lo');

export default function SetsApp({ uid, isAdmin = false }: { uid: string; isAdmin?: boolean }) {
  const route = useRoute();
  const { loaded, error } = useSetsData(uid);
  const [, sub, third, pid] = route;

  // 画面が変わったら上から
  useEffect(() => {
    // 新しいブラウザでは scrollTo が Promise を返すので、そのまま返さない（React が片付けの関数と取り違える）
    window.scrollTo(0, 0);
  }, [sub, third, pid]);

  let body;
  // 読み込めないとき・読み込み中も、ほかのページと同じく「ホームへ戻る」と題名を出す（2026-12-17 見た目の統一）
  if (error || !loaded)
    body = (
      <div className="stack">
        <HomeLink />
        <h1 className="ks-h1">{pageName(uid, '#/sets', '過去問セット')}</h1>
        {error ? <div className="notice error">問題の一覧を読み込めませんでした：{error}</div> : <Spinner />}
      </div>
    );
  else if (!sub) body = <SetList uid={uid} loaded={loaded} />;
  else if (sub === 'new') body = <Builder uid={uid} loaded={loaded} />;
  else if (sub === 'import') body = <ImportView uid={uid} loaded={loaded} />;
  else if (sub === 'check' && isAdmin)
    body = (
      <Suspense fallback={<Spinner />}>
        <PageCheck uid={uid} items={loaded.data.items} />
      </Suspense>
    );
  else if (third === 'p' && pid) body = <ProblemView uid={uid} setId={sub} pid={pid} loaded={loaded} canBooklet={isAdmin} />;
  else if (third === 'add') body = <AddView uid={uid} setId={sub} loaded={loaded} />;
  else body = <SetView uid={uid} setId={sub} loaded={loaded} tab={third === 'rui' ? 'rui' : 'kako'} />;
  return (
    <div className="app ks">
      {body}
    </div>
  );
}

/* ---------- セットの一覧 ---------- */

function SetList({ uid, loaded }: { uid: string; loaded: Loaded }) {
  const { sets, error } = useSets(uid);
  useFixNames(uid, sets, loaded);
  return (
    <div className="stack">
      <HomeLink />
      <div className="row ks-headrow">
        {/* ホームで入口の名前を変えていれば、その名前（src/lib/pageName.ts） */}
        <h1 className="ks-h1">{pageName(uid, '#/sets', '過去問セット')}</h1>
        <span className="spacer" />
        <a className="btn small" href="#/sets/import">
          記録を取り込む
        </a>
        <a className="btn small primary" href="#/sets/new">
          作成
        </a>
      </div>
      {error && <div className="notice error">セットを読み込めませんでした：{error}</div>}
      {!sets ? (
        <Spinner />
      ) : sets.length === 0 ? (
        <p className="muted">まだセットがありません。「作成」から作れます。</p>
      ) : (
        // 一覧には「削除」を置かない。消すのはセットを開いた画面のいちばん下だけ（本人の希望・2026-12-10「削除が手軽すぎる」）。
        // 1つのセットを、ホームの入口と同じタイル（科目の絵・2列）にする（本人の希望・2026-12-22「あじけない」→ 4案から「ホームと同じタイル」）
        <div className="ks-sets">
          {sets.map((s) => {
            const sm = summary(s, loaded.byId);
            const fresh = newMatches(s, loaded.data.items).length;
            return (
              <a key={s.id} className="ks-set" href={`#/sets/${encodeURIComponent(s.id)}`}>
                <span className="portal-icon exam">
                  <SubjectIcon s={setSubject(s, loaded.byId)} />
                </span>
                <b>{s.name}</b>
                <span className="ks-set-meta">
                  <span>
                    {sm.solved} / {sm.total}題
                  </span>
                  {sm.ratio != null && <span>平均 {Math.round(sm.ratio * 100)}%</span>}
                </span>
                {fresh > 0 && <span className="ks-badge">新しい問題 {fresh}題</span>}
                <span className="ks-set-bar" role="img" aria-label={`解いた ${sm.solved} / ${sm.total}題`}>
                  <i style={{ width: `${sm.total ? (sm.solved / sm.total) * 100 : 0}%` }} />
                </span>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** セットの科目（作ったときの条件。なければ入っている問題から） */
function setSubject(set: KSet, byId: Map<string, Item>): string {
  return set.cond.s || set.ids.map((id) => byId.get(id)?.s).find((x) => !!x) || '';
}

/** 一覧のタイルの科目の絵（ホームの入口の絵と同じ線の太さ・大きさ）。絵のない科目はホームの「過去問」の絵 */
function SubjectIcon({ s }: { s: string }) {
  const c = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (s === '物理')
    // 原子
    return (
      <svg {...c}>
        <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)" />
      </svg>
    );
  if (s === '化学')
    // 三角フラスコ
    return (
      <svg {...c}>
        <path d="M9.5 3h5" />
        <path d="M10.5 3v6.2L5 18.6A1.6 1.6 0 0 0 6.4 21h11.2a1.6 1.6 0 0 0 1.4-2.4L13.5 9.2V3" />
        <path d="M7.6 15h8.8" />
      </svg>
    );
  if (s === '数学')
    // Σ
    return (
      <svg {...c}>
        <path d="M17.5 6.5V4.5h-11l6 7.5-6 7.5h11v-2" />
      </svg>
    );
  if (s === '英語')
    // 開いた本
    return (
      <svg {...c}>
        <path d="M12 7.5v13" />
        <path d="M3 5.5a1 1 0 0 1 1-1h4.5A3.5 3.5 0 0 1 12 8a3.5 3.5 0 0 1 3.5-3.5H20a1 1 0 0 1 1 1V17a1 1 0 0 1-1 1h-5a3 3 0 0 0-3 2.5A3 3 0 0 0 9 18H4a1 1 0 0 1-1-1z" />
      </svg>
    );
  return (
    <svg {...c}>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9 11h7M9 15h7M9 7h3" />
    </svg>
  );
}

/**
 * 前の付け方（年度入り）で自動に付いた名前を、今の付け方（年度なし。本人の希望・2026-12-11「年度表示いらん」）に直す（1回だけ）。
 * 自分で付けた名前は変えない
 */
function useFixNames(uid: string, sets: KSet[] | null | undefined, loaded: Loaded) {
  const done = useRef(new Set<string>());
  useEffect(() => {
    for (const s of sets ?? []) {
      if (done.current.has(s.id)) continue;
      const items = s.ids.map((id) => loaded.byId.get(id)).filter((x): x is Item => !!x);
      const next = fixedName(s.name, s.cond, items);
      if (!next) continue;
      done.current.add(s.id);
      report(renameSet(uid, s.id, next, s.full));
    }
  }, [uid, sets, loaded]);
}

/**
 * どの大問の類題として解いたか覚えていない類題（2026-12-21 より前の記録など）に、推した元の大問（logic.ts の ruiHomes）を1回だけ保存する。
 * 保存しないと、あとで元の大問の点数が変わったときに類題が別の大問の下へ動いてしまう
 */
function useFixRui(uid: string, set: KSet | null | undefined, loaded: Loaded) {
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (!set || done.current.has(set.id)) return;
    const m = unsavedRuiFrom(set, loaded.data, loaded.byId);
    if (!Object.keys(m).length) return;
    done.current.add(set.id);
    report(saveRuiFrom(uid, set.id, m));
  }, [uid, set, loaded]);
}

/* ---------- 記録を取り込む（演習記録のコード。importRecs.ts） ---------- */

const recName = (r: ImportRec) => `${r.s} ${r.y} 第${r.n}問`;

function ImportView({ uid, loaded }: { uid: string; loaded: Loaded }) {
  const { sets, error } = useSets(uid);
  const [text, setText] = useState('');
  const [recs, setRecs] = useState<ImportRec[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; id: string; added: number }[] | null>(null);
  const plan: ImportPlan | null = useMemo(
    () => (recs && sets ? planImport(loaded.data.items, recs, sets) : null),
    [recs, sets, loaded],
  );
  const read = () => {
    setErr('');
    setDone(null);
    try {
      setRecs(parseImport(text));
    } catch (e) {
      setRecs(null);
      setErr(errText(e));
    }
  };
  const todo = plan ? plan.subjects.filter((p) => !p.set || p.added > 0 || p.addIds.length > 0) : [];
  const run = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setErr('');
    try {
      const started = todo.map((p) => ({ p, ...importSubject(uid, p) }));
      // 電波がないと、端末に保存されてもサーバーに届くまで終わらない。少し待って届かなければ、ほかの保存と同じく先に進む（つながったら送られる）
      const all = Promise.all(started.map((x) => x.done));
      all.catch((e: unknown) => {
        setDone(null);
        setErr('取り込めませんでした：' + errText(e));
      });
      await Promise.race([all, new Promise((ok) => setTimeout(ok, 4000))]);
      setDone(started.map((x) => ({ name: x.p.name, id: x.id, added: x.p.added })));
      setRecs(null);
      setText('');
    } catch (e) {
      setErr('取り込めませんでした：' + errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <a className="btn small ks-back" href="#/sets">
        ← 一覧
      </a>
      <h1 className="ks-h1">記録を取り込む</h1>
      <p className="small muted ks-note">
        claude.ai の「東大過去問 演習記録」で出したコードを貼りつけてください。
      </p>
      <label className="field">
        <span>コード</span>
        <textarea
          className="ks-paste"
          rows={6}
          value={text}
          spellCheck={false}
          placeholder='{"kind":"enshu-kako","v":1,"recs":[…]}'
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="row">
        <button type="button" className="btn" onClick={read} disabled={!text.trim() || busy}>
          読む
        </button>
      </div>
      {err && <div className="notice error">{err}</div>}
      {error && <div className="notice error">セットを読み込めませんでした：{error}</div>}
      {recs && !sets && <Spinner />}
      {done && (
        <div className="notice ok stack">
          <span>取り込みました。</span>
          <ul className="ks-list">
            {done.map((r) => (
              <li key={r.id}>
                <a href={`#/sets/${encodeURIComponent(r.id)}`}>{r.name}</a>：記録 {r.added}件
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan && recs && (
        <section className="panel stack">
          <h2 className="ks-h2">取り込む内容（コードの記録 {recs.length}件）</h2>
          {plan.subjects.length > 0 ? (
            <ul className="ks-list">
              {plan.subjects.map((p) => (
                <li key={p.s}>
                  <b>{p.name}</b>：{p.set ? '前からあるセットに追加' : `新しく作成（${p.cond.y0}–${p.cond.y1}年度・${p.addIds.length}題）`}
                  {' ・ '}記録 {p.added}件（{p.problems}題、{p.years[0] === p.years[1] ? p.years[0] : `${p.years[0]}–${p.years[1]}`}年度）
                  {p.dup > 0 && ` ・ すでに入っている ${p.dup}件は飛ばす`}
                  {p.set && p.addIds.length > 0 && ` ・ 表に ${p.addIds.length}題を追加`}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">セットに入れられる記録がありません。</p>
          )}
          {plan.missing.length > 0 && (
            <div className="notice warn">
              羅針盤に問題が見つからない記録が {plan.missing.length}件 あります。セットに入れられないので取り込みません：
              {plan.missing.map(recName).join('、')}
            </div>
          )}
          {plan.other.length > 0 && (
            <div className="notice info">東大の数学・物理・化学ではない記録 {plan.other.length}件は取り込みません。</div>
          )}
          <div className="row">
            <button type="button" className="btn primary" onClick={() => void run()} disabled={busy || todo.length === 0}>
              {busy ? '取り込み中…' : todo.length === 0 ? '新しい記録はありません' : '取り込む'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------- セットを作る ---------- */

function Chips<T extends string | number>({
  values,
  selected,
  onToggle,
  label,
}: {
  values: T[];
  selected: (v: T) => boolean;
  onToggle: (v: T) => void;
  label: (v: T) => string;
}) {
  return (
    <div className="chips">
      {values.map((v) => (
        <button key={String(v)} type="button" className="chip" aria-pressed={selected(v)} onClick={() => onToggle(v)}>
          {label(v)}
        </button>
      ))}
    </div>
  );
}

/** 年度の入力（4けたの数字なら年度、空なら null、それ以外は NaN） */
const yearOf = (v: string): number | null => {
  const t = v.trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!t) return null;
  return /^\d{4}$/.test(t) ? Number(t) : Number.NaN;
};

/**
 * セットを作る。大学・科目・年度（打ち込み）の3つで作れる（本人の希望・2026-12-06「東大 2000〜2023 で24年分のセット」）。
 * 見出しは出さず、ボタンは「作成」だけ（本人の希望・2026-12-06）。
 * 大問・キーワード・1題ずつ外す・名前・満点は「細かく選ぶ」の中。題数・年数は出さない（本人の希望）
 */
function Builder({ uid, loaded, base }: { uid: string; loaded: Loaded; base?: KSet }) {
  const items = loaded.data.items;
  const univs = useMemo(() => univList(items), [items]);
  // base があれば「追加」（あとから足す）：科目はそのセットのまま、大学は初めからそのセットの大学。
  // 大学は1つだけ選ぶ（本人の希望・2026-12-12「東大と名古屋大とか複数選択しないやろ」）。
  // 前に大学を何個か選んで作ったセットは、そのセットの大学のうち一覧で先に来る1つを初めに選ぶ（保存した条件はそのまま）
  const [us, setUs] = useState<string[]>(() => {
    const first = base ? univs.find((u) => base.cond.u.includes(u)) : undefined;
    return first ? [first] : univs.slice(0, 1);
  });
  const subjects = useMemo(() => subjectsFor(items, us), [items, us]);
  const [s0, setS] = useState('');
  const s = base ? base.cond.s : subjects.includes(s0) ? s0 : '';
  const bounds = useMemo(() => (s ? yearBounds(items, us, s) : null), [items, us, s]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const f = yearOf(from);
  const t = yearOf(to);
  const y0 = f ?? bounds?.[0] ?? 0;
  const y1 = t ?? bounds?.[1] ?? 0;
  const yearsOk = !Number.isNaN(y0) && !Number.isNaN(y1) && y0 <= y1;
  const dais = useMemo(() => (s ? daiList(items, us, s) : []), [items, us, s]);
  const [off, setOff] = useState<number[]>([]); // 外した大問
  const ns = dais.filter((n) => !off.includes(n));
  const [kw, setKw] = useState('');
  const cond: Cond = { u: us, s, y0, y1, n: ns, kw: kw.trim() };
  const all = s && yearsOk ? matches(items, cond) : [];
  const found = all.filter((it) => !base || !base.ids.includes(it.id));
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const chosen = found.filter((it) => !unchecked.has(it.id));
  const [name, setName] = useState('');
  const [full, setFull] = useState('');
  const fullNum = full.trim() === '' ? defaultFull(cond) : Number(full);
  const fullOk = Number.isFinite(fullNum) && fullNum > 0 && fullNum <= 1000;

  const make = () => {
    if (!chosen.length || !fullOk) return;
    if (base) {
      const merged = mergeCond(base.cond, cond);
      const before = base.ids.map((id) => loaded.byId.get(id)).filter((x): x is Item => !!x);
      const rename = renamedAfterAdd(base.name, base.cond, before, merged, [...before, ...chosen]);
      const ids = chosen.map((it) => it.id);
      const off = found.filter((it) => unchecked.has(it.id)).map((it) => it.id);
      report(addToSet(uid, base.id, ids, merged, rename ?? undefined, skipAfterAdd(base, items, merged, ids, off)));
      go(`/sets/${encodeURIComponent(base.id)}`);
      return;
    }
    const { id, done } = createSet(uid, {
      name: name.trim() || autoName(cond, chosen),
      full: fullNum,
      cond,
      ids: chosen.map((it) => it.id),
      skip: found.filter((it) => unchecked.has(it.id)).map((it) => it.id),
    });
    report(done);
    go(`/sets/${encodeURIComponent(id)}`);
  };

  return (
    <div className="stack">
      <a className="btn small ks-back" href={base ? `#/sets/${encodeURIComponent(base.id)}` : '#/sets'}>
        ← {base ? base.name : '一覧'}
      </a>
      <section className="panel stack ks-form">
        <div className="frow">
          <span className="flab">大学</span>
          <Chips
            values={univs}
            selected={(u) => us.includes(u)}
            onToggle={(u) => setUs([u])}
            label={(u) => u}
          />
        </div>
        {us.length > 0 && !base && (
          <div className="frow">
            <span className="flab">科目</span>
            <Chips values={subjects} selected={(x) => x === s} onToggle={setS} label={(x) => x} />
          </div>
        )}
        <div className="frow">
          <span className="flab">年度</span>
          <div className="row ks-years">
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              placeholder={bounds ? String(bounds[0]) : '2000'}
              aria-label="年度（はじめ）"
            />
            <span>〜</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder={bounds ? String(bounds[1]) : '2026'}
              aria-label="年度（おわり）"
            />
          </div>
        </div>
        {(Number.isNaN(y0) || Number.isNaN(y1)) && <p className="small ks-warn">年度は4けたの数字で入れてください。</p>}
        {!Number.isNaN(y0) && !Number.isNaN(y1) && y0 > y1 && <p className="small ks-warn">はじめの年度をおわりの年度より前にしてください。</p>}
        {s && yearsOk && found.length === 0 && (
          <p className="small muted ks-note">{all.length ? '追加できる問題はありません（この年度の問題はもうセットに入っています）。' : 'この年度の問題は羅針盤にありません。'}</p>
        )}
        <button type="button" className="btn primary block" onClick={make} disabled={!chosen.length || !fullOk}>
          {base ? '追加' : '作成'}
        </button>
      </section>

      {s && (
        <details className="ks-more">
          <summary>細かく選ぶ</summary>
          <div className="stack ks-more-b">
            {dais.length > 0 && (
              <div className="frow">
                <span className="flab">大問</span>
                <Chips
                  values={dais}
                  selected={(n) => !off.includes(n)}
                  onToggle={(n) => setOff(off.includes(n) ? off.filter((x) => x !== n) : [...off, n])}
                  label={(n) => daiLabel(items, us, s, n)}
                />
              </div>
            )}
            <div className="frow ks-form">
              <span className="flab">言葉</span>
              <input
                type="text"
                value={kw}
                onChange={(e) => setKw(e.target.value)}
                placeholder="分野や内容で絞る（例：コンデンサー、構造決定）"
                aria-label="キーワード"
              />
            </div>
            {found.length > 0 && (
              <div className="stack ks-pick">
                <div className="row">
                  <span className="spacer" />
                  <button type="button" className="btn small" onClick={() => setUnchecked(new Set())} disabled={!unchecked.size}>
                    全部選ぶ
                  </button>
                  <button type="button" className="btn small" onClick={() => setUnchecked(new Set(found.map((it) => it.id)))} disabled={!chosen.length}>
                    全部外す
                  </button>
                </div>
                <ul className="ks-list">
                  {found.map((it) => (
                    <li key={it.id}>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={!unchecked.has(it.id)}
                          onChange={(e) => {
                            const n = new Set(unchecked);
                            if (e.target.checked) n.delete(it.id);
                            else n.add(it.id);
                            setUnchecked(n);
                          }}
                        />
                        <span>
                          <span className="ks-name">{itemName(it)}</span>
                          {!it.sol && <span className="ks-tag">解答なし</span>}
                          {!it.an && <span className="ks-tag">分析なし</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!base && (
              <>
            <label className="field">
              <span>セットの名前</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName(cond, chosen)} maxLength={60} />
            </label>
            <label className="field">
              <span>大問1つの満点（点）</span>
              <input
                type="number"
                inputMode="decimal"
                min={1}
                step={0.5}
                value={full}
                onChange={(e) => setFull(e.target.value)}
                placeholder={String(defaultFull(cond))}
              />
              {kokugoNote(cond, fullNum) && <KokugoNote />}
            </label>
              </>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

/** セットを開けないとき（読み込めない・見つからない）。どの画面からも一覧へ戻れるようにする */
function NoSet({ gone, children }: { gone?: boolean; children?: string }) {
  return (
    <div className="stack">
      <a className="btn small ks-back" href="#/sets">
        ← 一覧
      </a>
      {gone ? <p className="muted">このセットは見つかりませんでした（消したか、別のアカウントのセットです）。</p> : <div className="notice error">{children}</div>}
    </div>
  );
}

/** あとから問題を足す（#/sets/{id}/add）。作る画面と同じで、科目はそのセットのまま */
function AddView({ uid, setId, loaded }: { uid: string; setId: string; loaded: Loaded }) {
  const { set, error } = useSet(uid, setId);
  if (error) return <NoSet>{`セットを読み込めませんでした：${error}`}</NoSet>;
  if (set === undefined) return <Spinner />;
  if (set === null) return <NoSet gone />;
  return <Builder uid={uid} loaded={loaded} base={set} />;
}

/* ---------- 演習記録の表 ---------- */

function SetView({ uid, setId, loaded, tab }: { uid: string; setId: string; loaded: Loaded; tab: 'kako' | 'rui' }) {
  const { set, error } = useSet(uid, setId);
  const [editing, setEditing] = useState(false);
  useFixNames(uid, set ? [set] : null, loaded);
  useFixRui(uid, set, loaded);
  if (error) return <NoSet>{`セットを読み込めませんでした：${error}`}</NoSet>;
  if (set === undefined) return <Spinner />;
  if (set === null) return <NoSet gone />;
  const { byId, data } = loaded;
  const grid = gridOf(set, byId);
  const fresh = newMatches(set, data.items);
  const groups = ruiGroups(set, data, byId, today());
  // 「過去問｜類題」の切り替えは、類題を出せる科目（東大・京大の物理・化学）のセットか、類題の記録・足した類題があるセットだけ
  const canRui = groups.length > 0 || set.ids.some((id) => !!data.sim[id]);
  const view = canRui ? tab : 'kako';
  const missing = set.ids.filter((id) => !byId.has(id)).length;
  const base = `#/sets/${encodeURIComponent(set.id)}`;

  return (
    <div className="stack">
      <a className="btn small ks-back" href="#/sets">
        ← 一覧
      </a>
      <div className="row ks-headrow">
        <h1 className="ks-h1">{set.name}</h1>
        <span className="spacer" />
        <a className="btn small" href={`#/sets/${encodeURIComponent(set.id)}/add`}>
          追加
        </a>
        <button type="button" className="btn small" onClick={() => setEditing(!editing)} aria-expanded={editing}>
          設定
        </button>
      </div>
      {editing && <SetSettings uid={uid} set={set} onDone={() => setEditing(false)} />}
      {canRui && (
        <nav className="seg ks-view" aria-label="表示">
          <button type="button" aria-pressed={view === 'kako'} onClick={() => go(base.slice(1))}>
            過去問
          </button>
          <button type="button" aria-pressed={view === 'rui'} onClick={() => go(base.slice(1) + '/rui')}>
            類題
          </button>
        </nav>
      )}
      {view === 'rui' ? (
        <RuiList set={set} groups={groups} />
      ) : (
        <>
          {fresh.length > 0 && (
            <div className="notice info row">
              <span>同じ条件に合う問題が {fresh.length}題 増えました（{fresh.slice(0, 3).map(itemName).join('・')}{fresh.length > 3 ? ' など' : ''}）</span>
              <span className="spacer" />
              <button type="button" className="btn small primary" onClick={() => {
                  const before = set.ids.map((id) => byId.get(id)).filter((x): x is Item => !!x);
                  const rename = renamedAfterAdd(set.name, set.cond, before, set.cond, [...before, ...fresh]);
                  report(addToSet(uid, set.id, fresh.map((it) => it.id), undefined, rename ?? undefined));
                }}>
                追加
              </button>
              <button type="button" className="btn small" onClick={() => report(skipNew(uid, set.id, fresh.map((it) => it.id)))}>
                今は追加しない
              </button>
            </div>
          )}
          {missing > 0 && <div className="notice warn">羅針盤から消えた問題が {missing}題 あります（記録は残っています）。</div>}

          <ScoreTable set={set} grid={grid} />
        </>
      )}

      {/* セットの削除は、セットを開いたこの画面のいちばん下だけに置く（一覧や「設定」には置かない。本人の希望・2026-12-10「削除が手軽すぎる」） */}
      <section className="ks-del">
        <p className="small muted">セットを削除すると、中の記録（点数・○×・メモ）もすべて消え、元に戻せません。</p>
        <DeleteButton
          label="セットを削除"
          onDelete={() => {
            report(deleteSet(uid, set.id));
            go('/sets');
          }}
        />
      </section>
    </div>
  );
}

/**
 * 演習記録の表。見た目は claude.ai のアーティファクト「過去問 演習記録（汎用）」の表と同じ
 * （本人の希望・2026-12-06「点数画面は元々あった汎用テンプレートをそのまま流用」）。色の段階も同じ。
 * 凡例の並び・言葉・位置（表の上）と、線・太字の付け方は共通テスト過去問演習の得点表とそろえる（2026-12-09）。
 * 表の上の数字（終わった割合など）・まだの大問・各大問の点・「演習した年度だけ表示」は出さない（本人の希望・2026-12-06）。
 * マスを押すと、その大問の問題が開く（記録はそこで付ける）。
 */
/* 表の点数を初回の結果で出すか最新の結果で出すか（この端末に覚える。はじめは初回。共通テスト過去問演習の得点表と同じ。2026-12-17 見た目の統一） */
const LB_KEY = 'kakoset:lb';
function readLb(): 'f' | 'l' {
  try {
    return localStorage.getItem(LB_KEY) === 'l' ? 'l' : 'f';
  } catch {
    return 'f';
  }
}

function ScoreTable({ set, grid }: { set: KSet; grid: ReturnType<typeof gridOf> }) {
  const [lb, setLbState] = useState<'f' | 'l'>(readLb);
  const setLb = (v: 'f' | 'l') => {
    setLbState(v);
    try {
      localStorage.setItem(LB_KEY, v);
    } catch {
      // 覚えておけなくても、この画面では切り替わる
    }
  };
  const pick = lb === 'f' ? firstRec : latest;
  const oneUniv = new Set(grid.rows.map((r) => r.u)).size <= 1;
  const rows = grid.rows;
  const link = (id: string) => `#/sets/${encodeURIComponent(set.id)}/p/${encodeURIComponent(id)}`;
  const colLabel = (i: number) => colLabelOf(grid, i);
  // 表にある満点（ふつうは1つ。東大の国語は40点と20点）
  const inGrid = [...new Set(rows.flatMap((r) => r.cells.flatMap((it) => (it ? [fullOf(set, it.id)] : []))))].sort((a, b) => b - a);
  const fulls = inGrid.length ? inGrid : [set.full];
  return (
    <>
      {/* 表の上の段：左に凡例、右に「点数　初回の結果｜最新の結果」。並び・言葉・形は共通テスト過去問演習の得点表と同じ（共通の部品の .tblhead・.legend・.segrow。docs/DESIGN.md） */}
      <div className="tblhead">
        <ul className="legend" aria-label="表の見かた">
          <li>
            得点率 50%
            <span className="grad" aria-hidden="true">
              <i className="sc0" />
              <i className="sc1" />
              <i className="sc2" />
              <i className="sc3" />
              <i className="sc4" />
              <i className="sc5" />
            </span>
            100%
          </li>
          <li>
            <i className="scpk" aria-hidden="true" />
            50%未満
          </li>
          <li>
            <i className="yel" aria-hidden="true" />
            「もう一度解く」の印を付けた大問
          </li>
          <li>{fulls.map((f) => `/${fmtScore(f)}`).join('・')} まだ記録がない（満点。押すと問題が開く）</li>
        </ul>
        <div className="segrow">
          <span className="segrow-lb">点数</span>
          <div className="seg" role="group" aria-label="表の点数">
            {(
              [
                ['f', '初回の結果'],
                ['l', '最新の結果'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={lb === v} onClick={() => setLb(v)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="kg-wrap">
        <table className="kg-grid">
          <caption className="ks-sr">{set.name}の得点表（年度×大問）</caption>
          <thead>
            <tr>
              <th scope="col" className="yh">
                年度
              </th>
              {grid.cols.map((n, i) => (
                <th key={n} scope="col">
                  {colLabel(i)}
                </th>
              ))}
              <th scope="col" className="tot">
                合計
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={grid.cols.length + 2}>
                  <p className="kg-scale" style={{ padding: '18px 10px' }}>
                    このセットには問題がありません
                  </p>
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const tot = rowTotal(set, r, pick);
              const inRow = r.cells.filter(Boolean).length;
              const rowFull = r.cells.reduce((a, it) => a + (it ? fullOf(set, it.id) : 0), 0);
              const done = r.cells.filter((it) => it && pick(set, it.id)).length;
              return (
                <tr key={r.key}>
                  <th scope="row">{oneUniv ? r.y : r.key}</th>
                  {r.cells.map((it, i) => {
                    if (!it) return <td key={i} className="kg-empty" />;
                    const l = pick(set, it.id);
                    const mk = set.redo.includes(it.id);
                    if (!l)
                      return (
                        <td key={i}>
                          <a className={'kg-dash' + (mk ? ' yel' : '')} href={link(it.id)} aria-label={`${r.key} ${it.lab} まだ記録がない。押すと問題が開く`}>
                            <span className="dm" aria-hidden="true">
                              /{fmtScore(fullOf(set, it.id))}
                            </span>
                          </a>
                        </td>
                      );
                    return (
                      <td key={i}>
                        <a
                          className={'kg-cell ' + shade(l.p / fullOf(set, it.id)) + (mk ? ' yel' : '')}
                          href={link(it.id)}
                          aria-label={`${r.key} ${it.lab} ${fmtScore(l.p)}点（${fmtScore(fullOf(set, it.id))}点中）${mk ? '、「もう一度解く」の印あり' : ''}。押すと問題が開く`}
                        >
                          <span className="n">{fmtScore(l.p)}</span>
                        </a>
                      </td>
                    );
                  })}
                  <td className="tot">
                    {tot ? (
                      <>
                        <span className="tn">{fmtScore(tot.got)}</span>
                        <small>/{fmtScore(tot.max)}</small>
                        {done < inRow && <span className="part">{done}題分</span>}
                      </>
                    ) : (
                      inRow > 0 && <span className="kg-totdash">/{fmtScore(rowFull)}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/**
 * 類題（#/sets/{id}/rui）。表の大問ごとに、近い問題を3題まで出す。類題の点数は表と合計には入らない（本人の希望・2026-12-17）。
 * 行を押すと問題が開き、記録はそこで付ける（セットの記録のドキュメントに入るが、問題の一覧 ids には足さない）。
 */
function RuiList({ set, groups }: { set: KSet; groups: RuiGroup[] }) {
  const link = (id: string) => `#/sets/${encodeURIComponent(set.id)}/p/${encodeURIComponent(id)}`;
  const years = ruiByYear(groups);
  // 年度ごとに開け閉め。最初は全部閉じる（本人の希望・2026-12-18）。問題を開いて戻ったときに閉じないよう、開いた年度はこのタブのあいだだけ覚える
  const okey = `ks:ruiopen:${set.id}`;
  const [open, setOpen] = useState<string[]>(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(okey) ?? '[]') as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggle = (key: string) => {
    const next = open.includes(key) ? open.filter((k) => k !== key) : [...open, key];
    setOpen(next);
    try {
      sessionStorage.setItem(okey, JSON.stringify(next));
    } catch {
      /* 覚えられなくても開け閉めはできる */
    }
  };
  return (
    <section className="stack ks-rui">
      {groups.length === 0 ? (
        <p className="muted">まだありません。</p>
      ) : (
        <>
          <div className="ks-rys">
            {years.map((y) => {
              const isOpen = open.includes(y.key);
              const bodyId = `ks-ry-${y.key.replace(/\s+/g, '-')}`;
              return (
                <div key={y.key} className={'ks-ry' + (isOpen ? ' is-open' : '')}>
                  <button type="button" className="fold ks-ryh" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => toggle(y.key)}>
                    <span className="chev" aria-hidden="true">
                      ▽
                    </span>
                    <span className="ks-ry-y">{y.label}</span>
                    <RuiDots set={set} groups={y.groups} />
                  </button>
                  {isOpen && (
                    <div id={bodyId} className="stack ks-ryb">
                      {y.groups.map((g) => {
                        const l = g.from && latest(set, g.from.id);
                        const mk = !!g.from && set.redo.includes(g.from.id);
                        return (
                          <div key={g.from?.id ?? '-'} className="panel ks-rg">
                            {g.from ? (
                              <a className="ks-rg-h" href={link(g.from.id)} aria-label={`${itemName(g.from)}（元の大問）を開く`}>
                                <span className="ks-name">{itemName(g.from)}</span>
                                {g.from && l && <span className={'kg-cell ks-rp ' + shade(l.p / fullOf(set, g.from.id)) + (mk ? ' yel' : '')}>{fmtScore(l.p)}</span>}
                                {!l && mk && <span className="kg-cell ks-rp yel">印</span>}
                                {g.lost.length > 0 && <span className="ks-rg-x">× {g.lost.join('・')}</span>}
                              </a>
                            ) : null}
                            <ul className="ks-rl">
                              {g.list.map(({ it, st }) => (
                                <li key={it.id}>
                                  <a className="ks-rr" href={link(it.id)}>
                                    <span className="ks-name">{itemName(it)}</span>
                                    <span className="spacer" />
                                    {/* 右は点数の札だけ（要復習＝「もう一度解く」の印は表と同じ黄色）。解き直しの日の管理はしない（本人の希望・2026-12-22） */}
                                    {st.k !== 'todo' && (
                                      <span className={'kg-cell ks-rp ' + shade(st.last.p / fullOf(set, it.id)) + (set.redo.includes(it.id) ? ' yel' : '')}>
                                        {fmtScore(st.last.p)}
                                      </span>
                                    )}
                                    {st.k === 'todo' && set.redo.includes(it.id) && <span className="kg-cell ks-rp yel">印</span>}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * 閉じた年度の見出しに出す、類題1題に1つの丸（本人の希望・2026-12-22「どのくらい復習終わってるかここからでもわかるように」）。
 * 解いた＝緑の輪の中を得点率の分だけ緑で塗る（円グラフ。満点で全部）・要復習（「もう一度解く」の印。表と同じ黄色）・まだ＝灰色の輪
 * （2026-12-22「解き直しの管理はしなくていい、要復習のやつだけ色付きで」「得点率別で緑の面積で出すやつは良かったから残して」）。
 * 元の大問ごとに少しあけ、開いたときの類題の行と同じ順に並べる。文字は出さない（2026-12-18「文字を極限まで減らして」）。読み上げだけ数を伝える
 */
function RuiDots({ set, groups }: { set: KSet; groups: RuiGroup[] }) {
  const dots = groups.map((g) =>
    g.list.map(({ it, st }) =>
      set.redo.includes(it.id) ? { k: 'redo', r: 0 } : st.k === 'todo' ? { k: 'todo', r: 0 } : { k: 'done', r: Math.min(1, Math.max(0, st.last.p / fullOf(set, it.id))) },
    ),
  );
  const all = dots.flat();
  const cnt = (k: string) => all.filter((x) => x.k === k).length;
  const label = [`解いた ${cnt('done') + cnt('redo')}（うち「もう一度解く」 ${cnt('redo')}）`, `まだ ${cnt('todo')}`].join('・');
  return (
    <span className="ks-dots" role="img" aria-label={`類題 ${all.length}題（${label}）`} title={label}>
      {dots.map((ds, i) => (
        <span key={i} className="ks-dg">
          {ds.map((d, j) => (
            <i
              key={j}
              className={'ks-dot ' + d.k}
              style={d.k === 'done' ? { background: `conic-gradient(var(--good) ${Math.round(d.r * 100)}%, transparent 0)` } : undefined}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

/** 東大の国語は第1問だけ配点が違う（logic.ts の fullOf） */
const KokugoNote = () => <span className="small muted">第1問（現代文）は40点になります。</span>;

function SetSettings({ uid, set, onDone }: { uid: string; set: KSet; onDone: () => void }) {
  const [name, setName] = useState(set.name);
  const [full, setFull] = useState(String(set.full));
  const f = Number(full);
  const ok = name.trim() !== '' && Number.isFinite(f) && f > 0 && f <= 1000;
  return (
    <section className="panel stack">
      <label className="field">
        <span>セットの名前</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </label>
      <label className="field">
        <span>大問1つの満点（点）</span>
        <input type="number" inputMode="decimal" min={1} step={0.5} value={full} onChange={(e) => setFull(e.target.value)} />
        {kokugoNote(set.cond, f) && <KokugoNote />}
      </label>
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={!ok}
          onClick={() => {
            report(renameSet(uid, set.id, name.trim(), f));
            onDone();
          }}
        >
          保存
        </button>
      </div>
    </section>
  );
}

/* ---------- 問題を解く ---------- */

/** タイマー（開いているあいだだけ。画面を離れても、同じタブなら続きから） */
function useTimer(key: string) {
  const load = () => {
    try {
      const v = JSON.parse(sessionStorage.getItem(key) || 'null') as { acc: number; at: number | null } | null;
      return v && typeof v.acc === 'number' ? v : { acc: 0, at: null };
    } catch {
      return { acc: 0, at: null };
    }
  };
  const [st, setSt] = useState(load);
  const [, tick] = useState(0);
  useEffect(() => {
    setSt(load());
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(st));
    } catch {
      // 覚えておけなくても、この画面のあいだは動く
    }
  }, [key, st]);
  useEffect(() => {
    if (st.at == null) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [st.at]);
  const sec = Math.floor((st.acc + (st.at != null ? Date.now() - st.at : 0)) / 1000);
  return {
    sec,
    running: st.at != null,
    start: () => setSt((s) => (s.at != null ? s : { acc: s.acc, at: Date.now() })),
    stop: () => setSt((s) => (s.at == null ? s : { acc: s.acc + Date.now() - s.at, at: null })),
    reset: () => setSt({ acc: 0, at: null }),
  };
}

/** 時間は「分:秒」（例 0:05・12:30・75:03）。共通テスト過去問演習のタイマーと同じ書き方（docs/DESIGN.md） */
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

function Figure({ uid, path, alt }: { uid: string; path: string; alt: string }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    imageUrl(uid, path).then(
      (u) => alive && setSrc(u),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [uid, path]);
  if (failed) return <p className="small muted ks-fig-err">（{alt}を読み込めませんでした）</p>;
  return src ? <ZoomFig src={src} alt={alt} lazy /> : <div className="ks-fig-wait" aria-label="図を読み込み中" />;
}

/**
 * 冊子のページ。スキャンの傾きと左右の余白を直し、1つの問題の中では字の大きさをそろえて出す（src/kakoset/pageFit.ts。本人の指摘・2026-12-24）。
 * どのページをどれだけの大きさにするかは全部のページで決まるので、そろうまでは待つ（読めなかったページは除いて決める。大きさを測れなかったページは、欄の幅いっぱいに出す）。
 * ink は読み込んだ書き込み。前に右の余白に書いた計算などが紙の外に出ないように、それも入る大きさにする
 */
function Pages({ uid, paths, alt, ink }: { uid: string; paths: string[]; alt: string; ink: Stroke[] }) {
  const [pages, setPages] = useState<({ src: string; size: PageSize | null } | null)[] | null>(null);
  const [fits, setFits] = useState<(PageFit | null)[]>([]);
  const els = useRef<(HTMLElement | null)[]>([]);
  const key = paths.join('\n');
  useEffect(() => {
    let alive = true;
    setPages(null);
    Promise.all(
      paths.map((path) =>
        imageUrl(uid, path)
          .then(async (src) => ({ src, size: await measurePage(src).catch(() => null) }))
          .catch(() => null),
      ),
    ).then((got) => alive && setPages(got));
    return () => {
      alive = false;
    };
  }, [uid, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!pages) return;
    const on = els.current.slice(0, pages.length);
    const marks = on.every((e) => !!e) ? inkOn(ink, on as HTMLElement[]) : [];
    setFits(fitPages(pages.map((p) => p && p.size), marks));
  }, [pages, ink]);
  return (
    <>
      {paths.map((path, i) => {
        const at = (el: HTMLElement | null) => {
          els.current[i] = el;
        };
        if (!pages) return <div key={path} ref={at} className="ks-fig-wait" aria-label="図を読み込み中" />;
        const p = pages[i];
        if (!p)
          return (
            <p key={path} ref={at} className="small muted ks-fig-err">
              （{alt}を読み込めませんでした）
            </p>
          );
        return <ZoomFig key={path} at={at} src={p.src} alt={alt} size={p.size ?? undefined} fit={fits[i]} />;
      })}
    </>
  );
}

/** 拡大の対象にする図（src/lib/zoom.ts。押した図から、画面に出ている図を順に見られる） */
const ZOOM_SEL = 'img.ks-fig';

/**
 * 図1枚。右上の虫めがねか、図そのものを押すと拡大して見られる（本人の希望・2026-12-12）。
 * 書き込みの「書く」のときと、ペンでさわったときは、図を押しても開かない（線を書くため）。虫めがねはいつでも開く。
 */
function ZoomFig({ src, alt, lazy, size, fit, at }: { src: string; alt: string; lazy?: boolean; size?: PageSize; fit?: PageFit | null; at?: (el: HTMLElement | null) => void }) {
  const img = useRef<HTMLImageElement>(null);
  const kind = useRef('');
  const open = () => img.current && openZoomFrom(img.current, ZOOM_SEL);
  return (
    <div className={'ks-figbox' + (fit ? ' fit' : '')} style={fit ? { aspectRatio: `1 / ${fit.h}` } : undefined}>
      <img
        ref={(el) => {
          img.current = el;
          at?.(el);
        }}
        width={size?.w}
        height={size?.h}
        data-fit={fit ? JSON.stringify(fit) : undefined}
        data-rot={fit?.rot || undefined}
        style={
          fit
            ? { width: `${fit.k * 100}%`, left: `${fit.x * 100}%`, top: `${(fit.y / fit.h) * 100}%`, transform: fit.rot ? `rotate(${fit.rot}deg)` : undefined }
            : undefined
        }
        className="ks-fig zm-able"
        src={src}
        alt={alt}
        loading={lazy ? 'lazy' : undefined}
        onPointerDown={(e) => {
          kind.current = e.pointerType;
        }}
        onClick={(e) => {
          if (kind.current === 'pen' || e.currentTarget.closest('.ks-inkwrap.write')) return;
          open();
        }}
      />
      <button type="button" className="ks-zbtn" data-noink="" aria-label={alt + 'を拡大して見る'} title="拡大して見る" onClick={open}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6" />
        </svg>
      </button>
    </div>
  );
}

const NO_INK: Stroke[] = [];
function FigView({ uid, fig, pages, ink }: { uid: string; fig: Fig; pages?: boolean; ink?: Stroke[] }) {
  return (
    <>
      {fig.svg && <ZoomFig src={fig.svg} alt={fig.alt} />}
      {pages ? <Pages uid={uid} paths={fig.images} alt={fig.alt} ink={ink ?? NO_INK} /> : fig.images.map((path) => <Figure key={path} uid={uid} path={path} alt={fig.alt} />)}
    </>
  );
}

/** 区切り1つ（pages は、冊子のページのとき。ink はその上の書き込み）。本文の段落は続けて1つの箱に、図はその間に（問題冊子の図は問題文の中の元の場所。src/lib/figAnchor.ts） */
function PaneView({ uid, p, pages, ink }: { uid: string; p: Pane; pages?: boolean; ink?: Stroke[] }) {
  const groups: ({ html: string } | { fig: Fig })[] = [];
  for (const b of p.blocks) {
    const last = groups[groups.length - 1];
    if ('html' in b && last && 'html' in last) last.html += b.html;
    else groups.push('html' in b ? { html: b.html } : b);
  }
  return (
    <section className={'ks-sec' + (p.cls ? ' ' + p.cls : '')}>
      <h3 className="ks-sec-h">{p.label}</h3>
      {groups.map((g, i) =>
        'html' in g ? <div key={i} className="ks-sec-b" dangerouslySetInnerHTML={{ __html: g.html }} /> : <FigView key={i} uid={uid} fig={g.fig} pages={pages} ink={ink} />,
      )}
    </section>
  );
}

const QVIEWS: { k: QView; label: string }[] = [
  { k: 'booklet', label: '冊子' },
  { k: 'text', label: '文字' },
];

const TABS: { k: Tab; label: string }[] = [
  { k: 'q', label: '問題' },
  { k: 'sol', label: '解答' },
  { k: 'an', label: '分析' },
];

function ProblemView({ uid, setId, pid, loaded, canBooklet }: { uid: string; setId: string; pid: string; loaded: Loaded; canBooklet: boolean }) {
  const { set, error } = useSet(uid, setId);
  const it = loaded.byId.get(pid);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [entryErr, setEntryErr] = useState('');
  const [tab, setTab] = useState<Tab>('q');
  // 元の問題冊子と文字版の両方がある問題は、冊子を先に出す（src/kakoset/format.ts の splitBooklet）。問題を開くたびに冊子から
  // 冊子しかない問題では、booklet＝欄の幅いっぱい・text＝前の狭い幅（どちらも冊子。切り替えのボタンの「文字」は noText）
  const [qview, setQview] = useState<QView>('booklet');
  // 冊子しかない問題：狭い幅のときの書き込みがあって、狭い幅のまま出すか（null は確かめている間）
  const [oldW, setOldW] = useState<boolean | null>(null);
  // 冊子しかない問題で、切り替えの「文字」を選んでいるか（文字版がないことだけを出す。本人の希望・2026-12-23）
  const [noText, setNoText] = useState(false);
  // もう一方の見せ方の、前の回の書き込みを開くとき：切り替えてから出す
  const [oldInk, setOldInk] = useState<{ v: QView; n: number } | null>(null);
  const [form, setForm] = useState<{ idx: number | null } | null>(null);
  const timer = useTimer(`ks-timer:${setId}:${pid}`);
  const tabsRef = useRef<HTMLDivElement>(null);
  // 原子量（化学）・数表（数学）：タイマーの帯の下に出して、画面についてくる（src/kakoset/RefPanel.tsx）
  const ref = useRefPanel(it ?? { id: pid, s: '' });

  useEffect(() => {
    setEntry(null);
    setEntryErr('');
    setTab('q');
    setQview('booklet');
    setOldW(null);
    setNoText(false);
    setOldInk(null);
    setForm(null);
    if (!it) return;
    let alive = true;
    loadEntry(uid, it).then(
      (e) => alive && setEntry(e),
      (e: Error) => alive && setEntryErr(errText(e)),
    );
    return () => {
      alive = false;
    };
  }, [uid, pid]); // eslint-disable-line react-hooks/exhaustive-deps

  const panes = useMemo(() => (entry ? panesOf(entry) : null), [entry]);
  const two = useMemo(() => (panes ? splitBooklet(panes.q) : null), [panes]);
  // 冊子のページを出すのは管理者だけ（元の冊子の転載にあたるため。docs/KAKOSET.md）。ほかの人には今までどおり文字版だけ
  // 冊子しかない問題（阪大・名大・東北大の物理）は、だれにでも今までどおり冊子を出す。幅はほかの大学の冊子とそろえる（本人の指摘・2026-12-23）
  const only = useMemo(() => !two && !!panes && isPageOnly(panes.q), [panes, two]);
  const booklet = (only || (!!two && canBooklet)) && qview === 'booklet';
  const qpanes = two ? two[booklet ? 'booklet' : 'text'] : (panes?.q ?? []);
  // 問題文への書き込み（共通テスト過去問演習と同じ使い勝手。src/kakoset/Ink.tsx）。冊子と文字版は別々に覚える
  const ink = useInk(uid, setId, booklet ? bookletPid(pid) : pid);
  const other = useOtherInk(uid, setId, only || (two && canBooklet) ? (booklet ? pid : bookletPid(pid)) : null);
  // 狭い幅のときの書き込みがある問題は、線がずれないように狭い幅のまま出す（「白紙から解き直す」でしまったら広い幅へ）
  useEffect(() => {
    if (!only) return;
    let alive = true;
    setOldW(null);
    keepsOldWidth(uid, setId, pid).then((keep) => {
      if (!alive) return;
      setOldW(keep);
      setQview(keep ? 'text' : 'booklet');
    });
    return () => {
      alive = false;
    };
  }, [only, uid, setId, pid]);
  const showQview = (v: QView) => {
    if (only) return setNoText(v === 'text');
    setOldInk(null);
    setQview(v);
  };
  /** 切り替えのボタンで、いま選ばれているほう */
  const shown: QView = only ? (noText ? 'text' : 'booklet') : qview;
  const { view: viewInk } = ink;
  useEffect(() => {
    if (!oldInk || oldInk.v !== qview) return;
    viewInk(oldInk.n);
    setOldInk(null);
  }, [oldInk, qview]); // eslint-disable-line react-hooks/exhaustive-deps
  // 冊子しかない問題：狭い幅でしまった前の回の書き込みを見終わったら、広い幅に戻す
  useEffect(() => {
    if (only && oldW === false && qview === 'text' && !oldInk && ink.viewN == null) setQview('booklet');
  }, [only, oldW, qview, oldInk, ink.viewN]);
  // 問題の図を動かせる小窓に出す（src/kakoset/FigWin.tsx）
  // 冊子と文字版の両方があれば、小窓に出すのは切り出した図だけ（ページ全体は出さない）
  const figs = useMemo(() => (panes ? figItems(two ? two.text : panes.q) : []), [panes, two]);
  const goFig = (i: number) => {
    setTab('q');
    setNoText(false);
    requestAnimationFrame(() =>
      document.querySelectorAll('.ks-inkwrap .ks-fig, .ks-inkwrap .ks-fig-wait, .ks-inkwrap .ks-fig-err')[i]?.scrollIntoView({ block: 'center' }),
    );
  };
  const fig = useFigWin(uid, pid, figs, booklet && !only ? null : goFig);
  if (error) return <NoSet>{`セットを読み込めませんでした：${error}`}</NoSet>;
  if (set === undefined) return <Spinner />;
  // 類題（表に入らない問題）は「類題」の一覧へ戻る
  const rui = !!set && !!it && !inTable(set, it);
  const back = (
    <a className="btn small ks-back" href={set ? `#/sets/${encodeURIComponent(setId)}${rui ? '/rui' : ''}` : '#/sets'}>
      ← {set ? set.name + (rui ? '（類題）' : '') : '一覧'}
    </a>
  );
  if (!set || !it)
    return (
      <div className="stack">
        {back}
        <p className="muted">この問題は見つかりませんでした。</p>
      </div>
    );

  const list = set.rec[pid] ?? [];
  /** i 番目の記録の書き込みが、何番としてしまってあるか */
  const no = (i: number) => inkNo(set.cut?.[pid], i);
  const last = no(list.length - 1);
  const turnOf = (n: number) => list.findIndex((_, i) => no(i) === n) + 1 || n;
  // 解答・分析は、点数を付ける画面を開いてから（本人の希望・2026-12-06「回答は点数入力まで出さない」）。記録があればいつでも見られる
  const revealed = !!form || list.length > 0;
  const openForm = (idx: number | null) => {
    if (idx == null) timer.stop();
    setForm({ idx });
    if (panes) setTab(panes.sol.length ? 'sol' : panes.an.length ? 'an' : 'q');
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: 'start' }));
  };
  const redo = set.redo.includes(pid);
  // 類題なら、どの大問の類題か（類題の一覧と同じ決め方。記録したあとは、初めて記録したときの大問＝ruiFrom）
  const ruiOf = rui ? ruiGroups(set, loaded.data, loaded.byId, today()).find((g) => g.list.some((x) => x.it.id === pid))?.from : null;
  // 前の問（表の並び：上の行から、左の大問から）
  const order = gridOf(set, loaded.byId).rows.flatMap((r) => r.cells.filter((x): x is Item => !!x).map((x) => x.id));
  const at = order.indexOf(pid);
  const link = (id: string) => `#/sets/${encodeURIComponent(setId)}/p/${encodeURIComponent(id)}`;

  return (
    <div className="stack">
      {back}
      <header className="ks-ph">
        {/* 問題の題名（羅針盤の「内容」。例：コンデンサーと交流）は出さない（本人の希望・2026-12-12「過去問セットは題名いらない」） */}
        <h1 className="ks-h1 ks-pt">{itemName(it)}</h1>
        {rui && <p className="small muted ks-src">{ruiOf ? `${itemName(ruiOf)} の類題（点数は表に入りません）` : '類題（点数は表に入りません）'}</p>}
        {entry?.source && <p className="small muted ks-src">{entry.source}</p>}
      </header>

      <div className="ks-timer">
        <div className="row" role="group" aria-label="タイマー">
          <span className="clock" aria-live="off">
            {clock(timer.sec)}
          </span>
          {timer.running ? (
            <button type="button" className="btn small" onClick={timer.stop}>
              一時停止
            </button>
          ) : (
            <button type="button" className="btn small" onClick={timer.start}>
              {timer.sec ? '再開' : '始める'}
            </button>
          )}
          <button type="button" className="btn small" onClick={timer.reset} disabled={!timer.sec || timer.running}>
            リセット
          </button>
          <span className="spacer" />
          {fig.button}
          {ref.button}
          {!form && (
            <button type="button" className="btn small primary" onClick={() => openForm(null)}>
              採点する
            </button>
          )}
        </div>
        {ref.panel}
        {tab === 'q' && panes && panes.q.length > 0 && !(only && (oldW == null || noText)) && <InkTools ink={ink} turn={turnOf} />}
      </div>
      {fig.win}

      {list.length > 0 && (
        <section className="panel ks-recs">
          <h2 className="ks-h2">記録</h2>
          <ul className="ks-list">
            {list.map((a, i) => (
              <li key={i} className="row ks-rec">
                <span className="ks-rec-n">{i + 1}回目</span>
                <span>{a.d}</span>
                <b className={'ks-rec-p ' + ratioClass(a.p, fullOf(set, it.id))}>
                  {fmtScore(a.p)}/{fmtScore(fullOf(set, it.id))}
                </b>
                {a.t != null && a.t > 0 && <span className="muted">{fmtTime(a.t)}</span>}
                {a.q && Object.keys(a.q).length > 0 && (
                  <span className="ks-rec-q">
                    {[...questionsFor(it), ...Object.keys(a.q).filter((k) => !questionsFor(it).includes(k))]
                      .filter((q) => a.q?.[q])
                      .map((q) => (
                        <span key={q} className={'ks-mk ' + a.q?.[q]}>
                          {q}
                          {a.q?.[q] === 'o' ? '○' : '×'}
                        </span>
                      ))}
                  </span>
                )}
                {a.m && <span className="ks-rec-m">{a.m}</span>}
                <span className="spacer" />
                {!ink.arch.includes(no(i)) && other.arch.includes(no(i)) && (
                  <button
                    type="button"
                    className="lnk small"
                    title={`${i + 1}回目のときの書き込みを、読むだけで出す`}
                    onClick={() => {
                      const v: QView = booklet ? 'text' : 'booklet';
                      setTab('q');
                      setNoText(false);
                      setQview(v);
                      setOldInk({ v, n: no(i) });
                    }}
                  >
                    書き込み
                  </button>
                )}
                {ink.arch.includes(no(i)) && (
                  <button
                    type="button"
                    className="lnk small"
                    aria-pressed={ink.viewN === no(i)}
                    title={`${i + 1}回目のときの書き込みを、読むだけで出す`}
                    onClick={() => {
                      setTab('q');
                      setNoText(false);
                      ink.view(ink.viewN === no(i) && !noText ? null : no(i));
                    }}
                  >
                    書き込み
                  </button>
                )}
                <button type="button" className="btn small" onClick={() => openForm(i)}>
                  直す
                </button>
                <DeleteButton onDelete={() => report(saveAttempts(uid, setId, pid, list.filter((_, j) => j !== i), undefined, no(i)))} />
              </li>
            ))}
          </ul>
          <label className="check">
            <input type="checkbox" checked={redo} onChange={(e) => report(setRedo(uid, setId, pid, e.target.checked))} />
            <span>もう一度解く</span>
          </label>
          {((ink.hasInk && !ink.arch.includes(last)) || (other.hasInk && !other.arch.includes(last))) && ink.viewN == null && (
            <p className="row small ks-fresh">
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  // 冊子と文字版の書き込みを、どちらも同じ回としてしまう
                  if (ink.hasInk && !ink.arch.includes(last)) ink.archive(last, list.length);
                  if (!other.arch.includes(last)) other.archive(last);
                  if (only) setOldW(false);
                  timer.reset();
                  setTab('q');
                  setNoText(false);
                }}
              >
                白紙から解き直す
              </button>
              <span className="muted">今の書き込みは「書き込み」から見られます。</span>
            </p>
          )}
        </section>
      )}

      <div className="tabs ks-tabs" role="tablist" aria-label="この問題の表示" ref={tabsRef}>
        {TABS.map((t) => {
          const n = panes ? panes[t.k].length : 0;
          const locked = t.k !== 'q' && !revealed;
          return (
            <button
              key={t.k}
              type="button"
              role="tab"
              aria-selected={tab === t.k}
              className={n ? undefined : 'ks-tab-none'}
              onClick={() => setTab(t.k)}
            >
              {t.label}
              {locked ? <span className="ks-tab-note">点数を付けるとき</span> : !n && panes && <span className="ks-tab-note">なし</span>}
            </button>
          );
        })}
      </div>
      <div role="tabpanel">
        {entryErr ? (
          <div className="notice error">問題を読み込めませんでした：{entryErr}</div>
        ) : !panes ? (
          <Spinner />
        ) : tab !== 'q' && !revealed ? (
          <p className="muted ks-locked">解答と分析は「採点する」から開きます。</p>
        ) : tab === 'q' && only && oldW == null ? (
          <Spinner />
        ) : panes[tab].length ? (
          tab === 'q' ? (
            <>
              {(two || only) && canBooklet && (
                <div className="seg fit ks-qv" role="group" aria-label="問題の見せ方">
                  {QVIEWS.map((v) => (
                    <button key={v.k} type="button" aria-pressed={shown === v.k} onClick={() => showQview(v.k)}>
                      {v.label}
                      {shown !== v.k && (only ? v.k === 'booklet' && ink.hasInk : other.hasInk) && <i className="ks-qv-ink" role="img" aria-label="書き込みあり" title="書き込みあり" />}
                    </button>
                  ))}
                </div>
              )}
              {only && noText ? (
                <p className="muted">この問題には文字起こしデータがありません。</p>
              ) : (
                <InkArea key={booklet ? 'b' : 't'} ink={ink}>
                  <div className={'ks-secs' + (booklet && !only ? ' ks-pages' : '')}>
                    {qpanes.map((p, i) =>
                      booklet && only && isBooklet(p) ? (
                        <div key={i} className="ks-pages ks-only">
                          <PaneView uid={uid} p={p} pages ink={ink.base} />
                        </div>
                      ) : (
                        <PaneView key={i} uid={uid} p={p} pages={isBooklet(p)} ink={ink.base} />
                      ),
                    )}
                  </div>
                </InkArea>
              )}
            </>
          ) : (
            <div className="ks-secs">
              {panes[tab].map((p, i) => (
                <PaneView key={i} uid={uid} p={p} />
              ))}
            </div>
          )
        ) : (
          <p className="muted">{tab === 'sol' ? 'この問題には解答がありません。' : tab === 'an' ? 'この問題には分析がありません。' : '問題文がありません。'}</p>
        )}
      </div>

      {form && (
        <ScoreForm
          key={String(form.idx)}
          full={fullOf(set, it.id)}
          qs={questionsFor(it)}
          initial={form.idx == null ? null : list[form.idx]}
          sec={timer.sec}
          redo={redo}
          onCancel={() => setForm(null)}
          onSave={(a, wantRedo) => {
            // 類題は、どの大問の類題として解いたかを覚える（初めての記録のときか、まだ覚えていないとき）。
            // 覚えないと、記録したあとに表の上の別の大問の下へ動いてしまう（2026-12-21）
            const from = ruiOf && (list.length === 0 || !set.ruiFrom?.[pid]) ? ruiOf.id : undefined;
            report(form.idx == null ? addAttempt(uid, setId, pid, list, a, from) : saveAttempts(uid, setId, pid, list.map((x, i) => (i === form.idx ? a : x)), from));
            if (wantRedo !== redo) report(setRedo(uid, setId, pid, wantRedo));
            if (form.idx == null) timer.reset();
            setForm(null);
          }}
        />
      )}

      <nav className="row ks-pn" aria-label="前の問">
        {at > 0 && (
          <a className="btn small" href={link(order[at - 1])}>
            ← 前の問
          </a>
        )}
      </nav>
      {!set.ids.includes(pid) && !rui && (
        <div className="notice info row">
          <span>この問題はセットに入っていません。</span>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => report(addToSet(uid, setId, [pid]))}>
            セットに追加
          </button>
        </div>
      )}
    </div>
  );
}

function ScoreForm({
  full,
  qs,
  initial,
  sec,
  redo,
  onSave,
  onCancel,
}: {
  /** この大問の満点 */
  full: number;
  qs: string[];
  initial: Attempt | null;
  sec: number;
  redo: boolean;
  onSave: (a: Attempt, redo: boolean) => void;
  onCancel: () => void;
}) {
  const [p, setP] = useState(initial ? String(initial.p) : '');
  const [min, setMin] = useState(() => {
    const t = initial ? initial.t : sec || null;
    return t == null ? '' : String(Math.round(t / 60));
  });
  const [d, setD] = useState(initial ? initial.d : today());
  const [m, setM] = useState(initial ? initial.m : '');
  const [marks, setMarks] = useState<Record<string, Mark>>(() => ({ ...(initial?.q ?? {}) }));
  const guess = scoreFromMarks(marks, full);
  const mark = (q: string, v: Mark) => {
    const n = { ...marks };
    if (n[q] === v) delete n[q];
    else n[q] = v;
    setMarks(n);
  };
  // 数えるのは今の設問だけ（取り込んだ記録には、演習記録の設問の名前で付いた ○× もある）
  const nO = qs.filter((q) => marks[q] === 'o').length;
  const nX = qs.filter((q) => marks[q] === 'x').length;
  const [r, setR] = useState(initial ? redo : isWeakScore(Number(p), full) || redo);
  const formRef = useRef<HTMLFormElement>(null);
  const pn = Number(p);
  const ok = p.trim() !== '' && validScore(pn, full) && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const mn = min.trim() === '' ? null : Number(min);
  return (
    <form
      ref={formRef}
      className="panel stack ks-score kf"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const a: Attempt = { p: pn, d, t: mn != null && Number.isFinite(mn) && mn >= 0 ? Math.round(mn * 60) : null, m: m.trim() };
        if (Object.keys(marks).length) a.q = marks;
        onSave(a, r);
      }}
    >
      <MarkDock qs={qs} marks={marks} onMark={mark} formRef={formRef} />
      <h2 className="ks-h2">{initial ? '記録を直す' : '点数を記録する'}</h2>
      <div className="ks-marks" role="group" aria-label="設問ごとの○×">
        <div className="row small muted">
          <span>設問ごとの○×</span>
          <span className="spacer" />
          <span>
            ○{nO} ・ ×{nX} ・ まだ{qs.length - nO - nX}
          </span>
        </div>
        <ul className="ks-qs">
          {qs.map((q) => (
            <li key={q}>
              <span className="ks-q">{q}</span>
              <span className="ox" role="group" aria-label={q}>
                <button type="button" className="o" aria-pressed={marks[q] === 'o'} aria-label={`${q} ○`} onClick={() => mark(q, 'o')}>
                  ○
                </button>
                <button type="button" className="x" aria-pressed={marks[q] === 'x'} aria-label={`${q} ×`} onClick={() => mark(q, 'x')}>
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="row">
        <label className="field ks-p">
          <span>点数（自己採点）</span>
          <span className="row">
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={full}
              step={0.5}
              value={p}
              onChange={(e) => {
                setP(e.target.value);
                if (!initial) setR(isWeakScore(Number(e.target.value), full) || redo);
              }}
              required
            />
            <span>/ {fmtScore(full)}点</span>
          </span>
          {guess != null && String(guess) !== p && (
            <button
              type="button"
              className="lnk small"
              onClick={() => {
                setP(String(guess));
                if (!initial) setR(isWeakScore(guess, full) || redo);
              }}
            >
              ○の割合で入れる（{fmtScore(guess)}点）
            </button>
          )}
        </label>
        <label className="field ks-min">
          <span>かかった時間（分）</span>
          <input type="number" inputMode="numeric" min={0} step={1} value={min} onChange={(e) => setMin(e.target.value)} />
        </label>
        <label className="field ks-d">
          <span>解いた日</span>
          <input type="date" value={d} onChange={(e) => setD(e.target.value)} />
        </label>
      </div>
      {p.trim() !== '' && !validScore(pn, full) && (
        <p className="small ks-warn">0〜{fmtScore(full)}点で、0.5点きざみで入れてください。</p>
      )}
      <label className="field">
        <span>メモ（間違えたところなど）</span>
        <textarea rows={2} value={m} onChange={(e) => setM(e.target.value)} maxLength={500} />
      </label>
      <label className="check">
        <input type="checkbox" checked={r} onChange={(e) => setR(e.target.checked)} />
        <span>もう一度解く</span>
      </label>
      <div className="row">
        <button type="submit" className="btn primary" disabled={!ok}>
          {initial ? '直す' : '記録する'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {initial ? 'やめる' : 'あとで記録する'}
        </button>
      </div>
    </form>
  );
}

/**
 * 採点の帯：解答を読みながら設問ごとの ○× を付ける（本人の希望・2026-12-23「回答を見ながらマルバツつけれるようにしたい」）。
 * 点数を付ける画面は長い解答の下にあるので、そこが見えていないあいだだけ、画面のいちばん下に止めて出す（問題・解答・分析のどのタブでも）。
 * ○か×を押すと、まだ付けていない次の設問へ進む。上の設問の名前を押せばその設問に戻れ、同じ印をもう一度押すと消える。
 */
function MarkDock({
  qs,
  marks,
  onMark,
  formRef,
}: {
  qs: string[];
  marks: Record<string, Mark>;
  onMark: (q: string, v: Mark) => void;
  formRef: RefObject<HTMLFormElement | null>;
}) {
  const [cur, setCur] = useState(() => qs.find((q) => !marks[q]) ?? qs[0]);
  const [hidden, setHidden] = useState(true);
  const strip = useRef<HTMLDivElement>(null);
  // 点数を付ける画面が帯の上まで来たら隠す（同じ ○× の一覧がそこにある）
  useEffect(() => {
    const f = formRef.current;
    if (!f) return;
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), { rootMargin: '0px 0px -150px 0px' });
    io.observe(f);
    return () => io.disconnect();
  }, [formRef]);
  // いまの設問を、横に並んだ名前の真ん中へ（scrollIntoView はページも動かすことがあるので使わない）
  useEffect(() => {
    const s = strip.current;
    const b = s?.querySelector<HTMLElement>('[aria-current]');
    if (s && b) s.scrollLeft = b.offsetLeft - (s.clientWidth - b.offsetWidth) / 2;
  }, [cur, hidden]);
  if (hidden) return null;
  const press = (v: Mark) => {
    const off = marks[cur] === v;
    onMark(cur, v);
    if (!off) setCur(nextUnmarked(qs, { ...marks, [cur]: v }, cur) ?? cur);
  };
  const left = qs.some((q) => !marks[q]);
  return (
    <div className="ks-dock" role="group" aria-label="解答を見ながら○×を付ける">
      <div className="ks-dock-in">
        <div className="ks-dock-qs" ref={strip}>
          {qs.map((q) => (
            <button
              key={q}
              type="button"
              className={'ks-dq ' + (marks[q] ?? '')}
              aria-current={q === cur ? 'true' : undefined}
              aria-label={q + (marks[q] ? (marks[q] === 'o' ? ' ○' : ' ×') : ' まだ')}
              onClick={() => setCur(q)}
            >
              {q}
              {marks[q] && <b>{marks[q] === 'o' ? '○' : '×'}</b>}
            </button>
          ))}
        </div>
        <div className="ks-dock-b">
          <span className="ks-dock-q" aria-live="polite">
            {cur}
          </span>
          <span className="ox" role="group" aria-label={cur}>
            <button type="button" className="o" aria-pressed={marks[cur] === 'o'} aria-label={`${cur} ○`} onClick={() => press('o')}>
              ○
            </button>
            <button type="button" className="x" aria-pressed={marks[cur] === 'x'} aria-label={`${cur} ×`} onClick={() => press('x')}>
              ×
            </button>
          </span>
          <button
            type="button"
            className={'btn' + (left ? '' : ' primary')}
            onClick={() => formRef.current?.querySelector('.ks-p')?.scrollIntoView({ block: 'center' })}
          >
            点数へ
          </button>
        </div>
      </div>
    </div>
  );
}

/** 点数を入れたとき、6割に届かなければ「もう一度解く」に最初から印を付けておく */
function isWeakScore(p: number, full: number) {
  return Number.isFinite(p) && p >= 0 && p < full * WEAK_RATIO;
}
