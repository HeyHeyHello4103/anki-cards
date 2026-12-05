import 'katex/dist/katex.min.css';
import './kakoset.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { go, useRoute } from '../lib/router';
import { imageUrl, loadEntry, loadSetsData } from './data';
import { inline, panesOf, type Entry, type Fig, type Pane, type Tab } from './format';
import {
  daiList,
  defaultFull,
  defaultName,
  fmtScore,
  fmtTime,
  gridOf,
  latest,
  matches,
  mergeCond,
  newMatches,
  rowTotal,
  shade,
  statsOf,
  subjectsFor,
  suggestions,
  summary,
  today,
  univList,
  questionsFor,
  scoreFromMarks,
  validScore,
  WEAK_RATIO,
  yearBounds,
  type Attempt,
  type Cond,
  type Item,
  type KSet,
  type Mark,
  type SetsData,
} from './logic';
import {
  addToSet,
  createSet,
  deleteSet,
  removeFromSet,
  renameSet,
  saveAttempts,
  setRedo,
  skipNew,
  watchSet,
  watchSets,
} from './store';

/**
 * 過去問セット（#/sets。docs/KAKOSET.md）。受験の羅針盤の問題から、範囲を選んで自分の演習セットを作り、点数を記録する。
 *   #/sets            … セットの一覧
 *   #/sets/new        … セットを作る
 *   #/sets/{id}       … 演習記録の表・類題
 *   #/sets/{id}/p/{問題の id} … 問題を解く
 */

type Loaded = { data: SetsData; byId: Map<string, Item> };

function useSetsData(uid: string): { loaded: Loaded | null; error: string } {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    loadSetsData(uid).then(
      (data) => alive && setLoaded({ data, byId: new Map(data.items.map((it) => [it.id, it])) }),
      (e: Error) => alive && setError(e.message || '読み込めませんでした'),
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
  useEffect(() => watchSets(uid, setSets, (e) => setError(e.message)), [uid]);
  return { sets, error };
}

function useSet(uid: string, id: string) {
  const [set, setSet] = useState<KSet | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => watchSet(uid, id, setSet, (e) => setError(e.message)), [uid, id]);
  return { set, error };
}

/** 書き込みの失敗を知らせる（電波がないときは端末に保存され、あとで送られるので失敗にはならない） */
function report(p: Promise<unknown>) {
  p.catch((e: Error) => alert('保存できませんでした：' + (e.message || e)));
}

const Spinner = () => <div className="spinner" aria-label="読み込み中" />;

function Tex({ text, as: As = 'span', className }: { text: string; as?: 'span' | 'div' | 'h1' | 'h2'; className?: string }) {
  return <As className={className} dangerouslySetInnerHTML={{ __html: inline(text) }} />;
}

const itemName = (it: Item) => `${it.u} ${it.y} ${it.lab}`;
const ratioClass = (p: number, full: number) => (p >= full * 0.8 ? 'hi' : p >= full * WEAK_RATIO ? 'mid' : 'lo');

export default function SetsApp({ uid }: { uid: string }) {
  const route = useRoute();
  const { loaded, error } = useSetsData(uid);
  const [, sub, third, pid] = route;

  // 画面が変わったら上から
  useEffect(() => {
    // 新しいブラウザでは scrollTo が Promise を返すので、そのまま返さない（React が片付けの関数と取り違える）
    window.scrollTo(0, 0);
  }, [sub, third, pid]);

  let body;
  if (error) body = <div className="notice error">問題の一覧を読み込めませんでした：{error}</div>;
  else if (!loaded) body = <Spinner />;
  else if (!sub) body = <SetList uid={uid} loaded={loaded} />;
  else if (sub === 'new') body = <Builder uid={uid} loaded={loaded} />;
  else if (third === 'p' && pid) body = <ProblemView uid={uid} setId={sub} pid={pid} loaded={loaded} />;
  else if (third === 'add') body = <AddView uid={uid} setId={sub} loaded={loaded} />;
  else body = <SetView uid={uid} setId={sub} loaded={loaded} />;
  return <div className="app ks">{body}</div>;
}

/* ---------- セットの一覧 ---------- */

function SetList({ uid, loaded }: { uid: string; loaded: Loaded }) {
  const { sets, error } = useSets(uid);
  return (
    <div className="stack">
      <a className="ks-back" href="#/">
        ← ホーム
      </a>
      <div className="row">
        <h1 className="ks-h1">過去問セット</h1>
        <span className="spacer" />
        <a className="btn primary" href="#/sets/new">
          作成
        </a>
      </div>
      {error && <div className="notice error">セットを読み込めませんでした：{error}</div>}
      {!sets ? (
        <Spinner />
      ) : sets.length === 0 ? (
        <p className="muted">まだセットがありません。「作成」から、大学・科目・年度を選んで作ってください。</p>
      ) : (
        <div className="ks-sets">
          {sets.map((s) => {
            const sm = summary(s);
            const fresh = newMatches(s, loaded.data.items).length;
            return (
              <div key={s.id} className="ks-set">
                <a className="ks-set-a" href={`#/sets/${encodeURIComponent(s.id)}`}>
                  <b>{s.name}</b>
                  <span className="ks-set-meta">
                    {s.ids.length}題 ・ 解いた {sm.solved}題{sm.ratio != null && ` ・ 平均 ${Math.round(sm.ratio * 100)}%`}
                  </span>
                  {fresh > 0 && <span className="ks-badge">新しい問題 {fresh}題</span>}
                </a>
                <button
                  type="button"
                  className="link-btn small ks-del"
                  onClick={() => {
                    if (!confirm(`セット「${s.name}」を消しますか？ このセットの記録も消え、元に戻せません。`)) return;
                    report(deleteSet(uid, s.id));
                  }}
                >
                  削除
                </button>
              </div>
            );
          })}
        </div>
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
  // base があれば「あとから足す」：科目はそのセットのまま、大学は初めからそのセットの大学
  const [us, setUs] = useState<string[]>(() => (base ? univs.filter((u) => base.cond.u.includes(u)) : univs.slice(0, 1)));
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
  const found = s && yearsOk ? matches(items, cond).filter((it) => !base || !base.ids.includes(it.id)) : [];
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const chosen = found.filter((it) => !unchecked.has(it.id));
  const [name, setName] = useState('');
  const [full, setFull] = useState('');
  const fullNum = full.trim() === '' ? defaultFull(cond) : Number(full);
  const fullOk = Number.isFinite(fullNum) && fullNum > 0 && fullNum <= 1000;

  const make = () => {
    if (!chosen.length || !fullOk) return;
    if (base) {
      report(addToSet(uid, base.id, chosen.map((it) => it.id), mergeCond(base.cond, cond)));
      go(`/sets/${encodeURIComponent(base.id)}`);
      return;
    }
    const { id, done } = createSet(uid, {
      name: name.trim() || defaultName(cond),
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
      <a className="ks-back" href={base ? `#/sets/${encodeURIComponent(base.id)}` : '#/sets'}>
        ← {base ? base.name : '過去問セット'}
      </a>
      <section className="panel stack ks-form">
        <div className="chip-row">
          <span className="chip-label">大学</span>
          <Chips
            values={univs}
            selected={(u) => us.includes(u)}
            onToggle={(u) => setUs(us.includes(u) ? us.filter((x) => x !== u) : univs.filter((x) => x === u || us.includes(x)))}
            label={(u) => u}
          />
        </div>
        {us.length > 0 && !base && (
          <div className="chip-row">
            <span className="chip-label">科目</span>
            <Chips values={subjects} selected={(x) => x === s} onToggle={setS} label={(x) => x} />
          </div>
        )}
        <div className="chip-row">
          <span className="chip-label">年度</span>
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
          <p className="small muted ks-note">{base ? '足せる問題はありません（この年度の問題はもうセットに入っています）。' : 'この年度の問題は羅針盤にありません。'}</p>
        )}
        <button type="button" className="btn primary block" onClick={make} disabled={!chosen.length || !fullOk}>
          {base ? '足す' : '作成'}
        </button>
      </section>

      {s && (
        <details className="ks-more">
          <summary>細かく選ぶ</summary>
          <div className="stack ks-more-b">
            {dais.length > 0 && (
              <div className="chip-row">
                <span className="chip-label">大問</span>
                <Chips
                  values={dais}
                  selected={(n) => !off.includes(n)}
                  onToggle={(n) => setOff(off.includes(n) ? off.filter((x) => x !== n) : [...off, n])}
                  label={(n) => String(n)}
                />
              </div>
            )}
            <div className="chip-row ks-form">
              <span className="chip-label">言葉</span>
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
                          <span className="ks-name">{itemName(it)}</span> <Tex text={it.t} />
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
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultName(cond)} maxLength={60} />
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
            </label>
              </>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

/** あとから問題を足す（#/sets/{id}/add）。作る画面と同じで、科目はそのセットのまま */
function AddView({ uid, setId, loaded }: { uid: string; setId: string; loaded: Loaded }) {
  const { set, error } = useSet(uid, setId);
  if (error) return <div className="notice error">セットを読み込めませんでした：{error}</div>;
  if (set === undefined) return <Spinner />;
  if (set === null) return <p className="muted">このセットは見つかりませんでした。</p>;
  return <Builder uid={uid} loaded={loaded} base={set} />;
}

/* ---------- 演習記録の表 ---------- */

function SetView({ uid, setId, loaded }: { uid: string; setId: string; loaded: Loaded }) {
  const { set, error } = useSet(uid, setId);
  const [editing, setEditing] = useState(false);
  if (error) return <div className="notice error">セットを読み込めませんでした：{error}</div>;
  if (set === undefined) return <Spinner />;
  if (set === null)
    return (
      <div className="stack">
        <a className="ks-back" href="#/sets">
          ← 過去問セット
        </a>
        <p className="muted">このセットは見つかりませんでした（消したか、別のアカウントのセットです）。</p>
      </div>
    );
  const { byId, data } = loaded;
  const grid = gridOf(set, byId);
  const fresh = newMatches(set, data.items);
  const sugg = suggestions(set, data, byId);
  const missing = set.ids.filter((id) => !byId.has(id)).length;

  return (
    <div className="stack">
      <a className="ks-back" href="#/sets">
        ← 過去問セット
      </a>
      <div className="row">
        <h1 className="ks-h1">{set.name}</h1>
        <span className="spacer" />
        <a className="btn small" href={`#/sets/${encodeURIComponent(set.id)}/add`}>
          足す
        </a>
        <button type="button" className="btn small" onClick={() => setEditing(!editing)} aria-expanded={editing}>
          設定
        </button>
      </div>
      {editing && <SetSettings uid={uid} set={set} onDone={() => setEditing(false)} />}
      {fresh.length > 0 && (
        <div className="notice info row">
          <span>同じ条件に合う問題が {fresh.length}題 増えました（{fresh.slice(0, 3).map(itemName).join('・')}{fresh.length > 3 ? ' など' : ''}）</span>
          <span className="spacer" />
          <button type="button" className="btn small primary" onClick={() => report(addToSet(uid, set.id, fresh.map((it) => it.id)))}>
            足す
          </button>
          <button type="button" className="btn small" onClick={() => report(skipNew(uid, set.id, fresh.map((it) => it.id)))}>
            今は足さない
          </button>
        </div>
      )}
      {missing > 0 && <div className="notice warn">羅針盤から消えた問題が {missing}題 あります（記録は残っています）。</div>}

      <ScoreTable set={set} grid={grid} />

      {sugg.length > 0 && (
        <section className="stack ks-sugg">
          <h2 className="ks-h2">類題</h2>
          <p className="small muted ks-note">
            点数が満点の6割に届かない大問と「もう一度解く」の印を付けた大問に、羅針盤の分析付きの問題から近いものを出しています。
          </p>
          {sugg.map((g) => (
            <div key={g.from.id} className="panel ks-sugg-group">
              <div className="ks-sugg-from">
                <span className="ks-name">{itemName(g.from)}</span> <Tex text={g.from.t} />
              </div>
              <ul className="ks-list">
                {g.list.map(({ it, inSet, solved }) => (
                  <li key={it.id} className="row ks-sugg-row">
                    <span className="ks-sugg-t">
                      <span className="ks-name">{itemName(it)}</span> <Tex text={it.t} />
                      {solved ? <span className="ks-tag">解いた</span> : inSet && <span className="ks-tag">セットにある</span>}
                    </span>
                    {inSet ? (
                      <a className="btn small" href={`#/sets/${encodeURIComponent(set.id)}/p/${encodeURIComponent(it.id)}`}>
                        開く
                      </a>
                    ) : (
                      <button type="button" className="btn small" onClick={() => report(addToSet(uid, set.id, [it.id]))}>
                        セットに足す
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/**
 * 演習記録の表と上の数字。見た目と決め方は claude.ai のアーティファクト「過去問 演習記録（汎用）」と同じ
 * （本人の希望・2026-12-06「点数画面は元々あった汎用テンプレートをそのまま流用」）。色の段階・数字の箱・凡例も同じ。
 * マスを押すと、その大問の問題が開く（記録はそこで付ける）。
 */
function ScoreTable({ set, grid }: { set: KSet; grid: ReturnType<typeof gridOf> }) {
  const [only, setOnly] = useState(() => {
    try {
      return localStorage.getItem('ks-only') === '1';
    } catch {
      return false;
    }
  });
  const st = statsOf(set, grid);
  const oneUniv = new Set(grid.rows.map((r) => r.u)).size <= 1;
  const rows = only ? grid.rows.filter((r) => r.cells.some((it) => it && latest(set, it.id))) : grid.rows;
  const link = (id: string) => `#/sets/${encodeURIComponent(set.id)}/p/${encodeURIComponent(id)}`;
  const colLabel = (i: number) => grid.rows.map((r) => r.cells[i]?.lab).find(Boolean) ?? `第${grid.cols[i]}問`;
  const n1 = (x: number) => fmtScore(Math.round(x * 10) / 10);
  return (
    <>
      {st.done === 0 ? (
        <p className="kg-msg">
          <strong>まだ記録はありません</strong>
          表の「—」を押すと、その大問の問題が開き、解いて得点を記録できます。
        </p>
      ) : (
        <>
          <dl className="kg-stats">
            <div>
              <dt>終わった割合</dt>
              <dd>
                {n1((st.done / Math.max(st.total, 1)) * 100)}%<small>{`${st.done}/${st.total}題`}</small>
              </dd>
            </div>
            <div>
              <dt>平均</dt>
              <dd>
                {st.avg == null ? '—' : n1(st.avg)}
                {st.pct != null && <small>{`/${fmtScore(set.full)} ・ ${Math.round(st.pct * 100)}%`}</small>}
              </dd>
            </div>
            <div>
              <dt>解き直しがまだ</dt>
              <dd>
                {st.redo}
                <small>題</small>
              </dd>
            </div>
            <div>
              <dt>次の年度</dt>
              <dd>
                {st.next ?? '—'}
                {st.next != null && <small>年度</small>}
              </dd>
            </div>
          </dl>
          {st.gaps.length > 0 && (
            <p className="kg-gaps">
              演習した年度のうち、まだの大問：<b>{(oneUniv ? st.gaps.map((g) => g.replace(/^\S+ /, '')) : st.gaps).join('・')}</b>
            </p>
          )}
        </>
      )}
      <div className="kg-tblhead">
        <p className="kg-scale">
          各大問 {fmtScore(set.full)} 点・{grid.cols.length} 問で {fmtScore(set.full * grid.cols.length)} 点
        </p>
        <label className="kg-only">
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => {
              setOnly(e.target.checked);
              try {
                localStorage.setItem('ks-only', e.target.checked ? '1' : '0');
              } catch {
                // 覚えておけなくても、この画面のあいだは切りかわる
              }
            }}
          />{' '}
          演習した年度だけ表示
        </label>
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
                計
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={grid.cols.length + 2}>
                  <p className="kg-scale" style={{ padding: '18px 10px' }}>
                    演習した年度はまだありません
                  </p>
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const tot = rowTotal(set, r);
              const inRow = r.cells.filter(Boolean).length;
              const done = r.cells.filter((it) => it && latest(set, it.id)).length;
              return (
                <tr key={r.key} className={done ? undefined : 'none'}>
                  <th scope="row">{oneUniv ? r.y : r.key}</th>
                  {r.cells.map((it, i) => {
                    if (!it) return <td key={i} className="kg-empty" />;
                    const list = set.rec[it.id] ?? [];
                    const l = list[list.length - 1];
                    const mk = set.redo.includes(it.id);
                    if (!l)
                      return (
                        <td key={i}>
                          <a className={'kg-dash' + (mk ? ' yel' : '')} href={link(it.id)} aria-label={`${r.key} ${it.lab} まだ記録がない。押すと問題が開く`}>
                            <span className="dm" aria-hidden="true">
                              —
                            </span>
                          </a>
                        </td>
                      );
                    return (
                      <td key={i}>
                        <a
                          className={'kg-cell ' + shade(l.p / set.full) + (mk ? ' yel' : '')}
                          href={link(it.id)}
                          aria-label={`${r.key} ${it.lab} ${fmtScore(l.p)}点（${fmtScore(set.full)}点中）${list.length > 1 ? `、${list.length}回分` : ''}${mk ? '、要復習の印あり' : ''}。押すと問題が開く`}
                        >
                          <span className="n">{fmtScore(l.p)}</span>
                          {list.length > 1 && <span className="s">{list.length}回</span>}
                        </a>
                      </td>
                    );
                  })}
                  <td className="tot">
                    {tot && (
                      <>
                        <span className="tn">{fmtScore(tot.got)}</span>
                        <small>/{fmtScore(tot.max)}</small>
                        {done < inRow && <span className="part">{done}題分</span>}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="kg-legend" aria-label="表の見かた">
        <li>
          5 割以上：低
          <span className="grad" aria-hidden="true">
            <i className="g0" />
            <i className="g1" />
            <i className="g2" />
            <i className="g3" />
            <i className="g4" />
            <i className="g5" />
          </span>
          高（濃いほど高得点）
        </li>
        <li>
          <i className="pk" aria-hidden="true" />5 割未満：要復習
        </li>
        <li>
          <i className="yel" aria-hidden="true" />
          黄：「もう一度解く」の印を付けた大問
        </li>
        <li>— まだ記録がない（押すと問題が開く）</li>
        <li>2回：同じ大問を 2 回演習（表は新しい方）</li>
      </ul>
    </>
  );
}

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
        <span className="spacer" />
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            if (!confirm(`セット「${set.name}」を消しますか？ このセットの記録も消え、元に戻せません。`)) return;
            report(deleteSet(uid, set.id));
            go('/sets');
          }}
        >
          セットを消す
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

const clock = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
};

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
  if (failed) return <p className="small muted">（{alt}を読み込めませんでした）</p>;
  return src ? <img className="ks-fig" src={src} alt={alt} loading="lazy" /> : <div className="ks-fig-wait" aria-label="図を読み込み中" />;
}

function FigView({ uid, fig }: { uid: string; fig: Fig }) {
  return (
    <>
      {fig.svg && <img className="ks-fig" src={fig.svg} alt={fig.alt} />}
      {fig.images.map((path) => (
        <Figure key={path} uid={uid} path={path} alt={fig.alt} />
      ))}
    </>
  );
}

/** 区切り1つ。本文の段落は続けて1つの箱に、図はその間に（問題冊子の図は問題文の中の元の場所。src/lib/figAnchor.ts） */
function PaneView({ uid, p }: { uid: string; p: Pane }) {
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
        'html' in g ? <div key={i} className="ks-sec-b" dangerouslySetInnerHTML={{ __html: g.html }} /> : <FigView key={i} uid={uid} fig={g.fig} />,
      )}
    </section>
  );
}

const TABS: { k: Tab; label: string }[] = [
  { k: 'q', label: '問題' },
  { k: 'sol', label: '解答' },
  { k: 'an', label: '分析' },
];

function ProblemView({ uid, setId, pid, loaded }: { uid: string; setId: string; pid: string; loaded: Loaded }) {
  const { set, error } = useSet(uid, setId);
  const it = loaded.byId.get(pid);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [entryErr, setEntryErr] = useState('');
  const [tab, setTab] = useState<Tab>('q');
  const [form, setForm] = useState<{ idx: number | null } | null>(null);
  const timer = useTimer(`ks-timer:${setId}:${pid}`);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setEntry(null);
    setEntryErr('');
    setTab('q');
    setForm(null);
    if (!it) return;
    let alive = true;
    loadEntry(uid, it).then(
      (e) => alive && setEntry(e),
      (e: Error) => alive && setEntryErr(e.message || '読み込めませんでした'),
    );
    return () => {
      alive = false;
    };
  }, [uid, pid]); // eslint-disable-line react-hooks/exhaustive-deps

  const panes = useMemo(() => (entry ? panesOf(entry) : null), [entry]);
  if (error) return <div className="notice error">セットを読み込めませんでした：{error}</div>;
  if (set === undefined) return <Spinner />;
  const back = (
    <a className="ks-back" href={set ? `#/sets/${encodeURIComponent(setId)}` : '#/sets'}>
      ← {set ? set.name : '過去問セット'}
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
  // 解答・分析は、点数を付ける画面を開いてから（本人の希望・2026-12-06「回答は点数入力まで出さない」）。記録があればいつでも見られる
  const revealed = !!form || list.length > 0;
  const openForm = (idx: number | null) => {
    if (idx == null) timer.stop();
    setForm({ idx });
    if (panes) setTab(panes.sol.length ? 'sol' : panes.an.length ? 'an' : 'q');
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: 'start' }));
  };
  const redo = set.redo.includes(pid);
  // 前後の問題（表の並び：上の行から、左の大問から）
  const order = gridOf(set, loaded.byId).rows.flatMap((r) => r.cells.filter((x): x is Item => !!x).map((x) => x.id));
  const at = order.indexOf(pid);
  const link = (id: string) => `#/sets/${encodeURIComponent(setId)}/p/${encodeURIComponent(id)}`;

  return (
    <div className="stack">
      {back}
      <header className="ks-ph">
        <div className="ks-name">{itemName(it)}</div>
        <Tex as="h1" className="ks-h1 ks-pt" text={it.t} />
        {entry?.source && <p className="small muted ks-src">{entry.source}</p>}
      </header>

      <div className="ks-timer row" role="group" aria-label="タイマー">
        <span className="ks-clock" aria-live="off">
          {clock(timer.sec)}
        </span>
        {timer.running ? (
          <button type="button" className="btn small" onClick={timer.stop}>
            止める
          </button>
        ) : (
          <button type="button" className="btn small" onClick={timer.start}>
            {timer.sec ? '続ける' : '始める'}
          </button>
        )}
        <button type="button" className="btn small" onClick={timer.reset} disabled={!timer.sec || timer.running}>
          0に戻す
        </button>
        <span className="spacer" />
        {!form && (
          <button type="button" className="btn small primary" onClick={() => openForm(null)}>
            解き終わった
          </button>
        )}
      </div>

      {list.length > 0 && (
        <section className="panel ks-recs">
          <h2 className="ks-h2">記録</h2>
          <ul className="ks-list">
            {list.map((a, i) => (
              <li key={i} className="row ks-rec">
                <span className="ks-rec-n">{i + 1}回目</span>
                <span>{a.d}</span>
                <b className={'ks-rec-p ' + ratioClass(a.p, set.full)}>
                  {fmtScore(a.p)}/{fmtScore(set.full)}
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
                <button type="button" className="link-btn small" onClick={() => openForm(i)}>
                  直す
                </button>
                <button
                  type="button"
                  className="link-btn small"
                  onClick={() => {
                    if (!confirm(`${i + 1}回目の記録を消しますか？`)) return;
                    report(saveAttempts(uid, setId, pid, list.filter((_, j) => j !== i)));
                  }}
                >
                  消す
                </button>
              </li>
            ))}
          </ul>
          <label className="check">
            <input type="checkbox" checked={redo} onChange={(e) => report(setRedo(uid, setId, pid, e.target.checked))} />
            <span>もう一度解く</span>
          </label>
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
              className={'ks-tab' + (n ? '' : ' none')}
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
          <p className="muted ks-locked">解答と分析は、「解き終わった」を押して点数を付けるときに開きます。</p>
        ) : panes[tab].length ? (
          <div className="ks-secs">
            {panes[tab].map((p, i) => (
              <PaneView key={i} uid={uid} p={p} />
            ))}
          </div>
        ) : (
          <p className="muted">{tab === 'sol' ? 'この問題には解答がありません。' : tab === 'an' ? 'この問題には分析がありません。' : '問題文がありません。'}</p>
        )}
      </div>

      {form && (
        <ScoreForm
          key={String(form.idx)}
          set={set}
          qs={questionsFor(it)}
          initial={form.idx == null ? null : list[form.idx]}
          sec={timer.sec}
          redo={redo}
          onCancel={() => setForm(null)}
          onSave={(a, wantRedo) => {
            const next = form.idx == null ? [...list, a] : list.map((x, i) => (i === form.idx ? a : x));
            report(saveAttempts(uid, setId, pid, next));
            if (wantRedo !== redo) report(setRedo(uid, setId, pid, wantRedo));
            if (form.idx == null) timer.reset();
            setForm(null);
          }}
        />
      )}

      <nav className="row ks-pn" aria-label="前後の問題">
        {at > 0 && (
          <a className="btn small" href={link(order[at - 1])}>
            ← 前の問題
          </a>
        )}
        <span className="spacer" />
        {at >= 0 && at < order.length - 1 && (
          <a className="btn small" href={link(order[at + 1])}>
            次の問題 →
          </a>
        )}
      </nav>
      {!set.ids.includes(pid) && (
        <div className="notice info row">
          <span>この問題はセットに入っていません。</span>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => report(addToSet(uid, setId, [pid]))}>
            セットに足す
          </button>
        </div>
      )}
      {set.ids.includes(pid) && list.length === 0 && (
        <div className="row">
          <span className="spacer" />
          <button
            type="button"
            className="link-btn small muted"
            onClick={() => {
              if (!confirm('この問題をセットから外しますか？（あとで「新しい問題」から足し直せます）')) return;
              report(removeFromSet(uid, setId, pid));
              go(`/sets/${encodeURIComponent(setId)}`);
            }}
          >
            この問題をセットから外す
          </button>
        </div>
      )}
    </div>
  );
}

function ScoreForm({
  set,
  qs,
  initial,
  sec,
  redo,
  onSave,
  onCancel,
}: {
  set: KSet;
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
  const guess = scoreFromMarks(marks, set.full);
  const mark = (q: string, v: Mark) => {
    const n = { ...marks };
    if (n[q] === v) delete n[q];
    else n[q] = v;
    setMarks(n);
  };
  const nO = Object.values(marks).filter((x) => x === 'o').length;
  const nX = Object.values(marks).filter((x) => x === 'x').length;
  const [r, setR] = useState(initial ? redo : isWeakScore(Number(p), set.full) || redo);
  const pn = Number(p);
  const ok = p.trim() !== '' && validScore(pn, set.full) && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const mn = min.trim() === '' ? null : Number(min);
  return (
    <form
      className="panel stack ks-score kf"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const a: Attempt = { p: pn, d, t: mn != null && Number.isFinite(mn) && mn >= 0 ? Math.round(mn * 60) : null, m: m.trim() };
        if (Object.keys(marks).length) a.q = marks;
        onSave(a, r);
      }}
    >
      <h2 className="ks-h2">{initial ? '記録を直す' : '点数を記録する'}</h2>
      <div className="ks-marks" role="group" aria-label="設問ごとの○×">
        <div className="row small muted">
          <span>設問ごとの○×（上の解答と見くらべて）</span>
          <span className="spacer" />
          <span>
            ○{nO} ・ ×{nX} ・ まだ{qs.length - nO - nX}
          </span>
        </div>
        <ul className="ks-qs">
          {qs.map((q) => (
            <li key={q}>
              <span className="ks-q">{q}</span>
              <button type="button" className="ks-ox o" aria-pressed={marks[q] === 'o'} aria-label={`${q} ○`} onClick={() => mark(q, 'o')}>
                ○
              </button>
              <button type="button" className="ks-ox x" aria-pressed={marks[q] === 'x'} aria-label={`${q} ×`} onClick={() => mark(q, 'x')}>
                ×
              </button>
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
              max={set.full}
              step={0.5}
              value={p}
              onChange={(e) => {
                setP(e.target.value);
                if (!initial) setR(isWeakScore(Number(e.target.value), set.full) || redo);
              }}
              required
            />
            <span>/ {fmtScore(set.full)}点</span>
          </span>
          {guess != null && String(guess) !== p && (
            <button
              type="button"
              className="link-btn small"
              onClick={() => {
                setP(String(guess));
                if (!initial) setR(isWeakScore(guess, set.full) || redo);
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
      {p.trim() !== '' && !validScore(pn, set.full) && (
        <p className="small ks-warn">0〜{fmtScore(set.full)}点で、0.5点きざみで入れてください。</p>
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

/** 点数を入れたとき、6割に届かなければ「もう一度解く」に最初から印を付けておく */
function isWeakScore(p: number, full: number) {
  return Number.isFinite(p) && p >= 0 && p < full * WEAK_RATIO;
}
