/**
 * 過去問セット（#/sets。docs/KAKOSET.md）の計算。画面とデータの保存からは切り離して、テストできるようにしている。
 */
import { dayKey } from '../lib/dates';

/** 羅針盤の1題（public/kakoset/sets.json の items。tools/kakoset-lib.mjs が作る） */
export type Item = {
  id: string;
  /** 大学（東大・京大 など） */
  u: string;
  /** 科目 */
  s: string;
  /** 年度 */
  y: number;
  /** 大問の番号（1から） */
  n: number;
  /** 大問の書き方（第2問・〔3〕・問題Ⅱ など） */
  lab: string;
  /** 扱う内容（題名の後半） */
  t: string;
  /** 分析があるか */
  an: boolean;
  /** 解答（略解）があるか */
  sol: boolean;
  /** 中身が入っているまとめファイル（なければ data/items/{id}.json） */
  b: string | null;
  kw?: string[];
  /** 設問の名前の並び（羅針盤の「設問ごとの整理」などから。なければ大問全体で ○×） */
  q?: string[];
};

export type SetsData = {
  v: number;
  updated: string;
  items: Item[];
  /** 東大・京大の物理・化学の大問 → 類題（[id, 近さ]、近い順） */
  sim: Record<string, [string, number][]>;
};

/** セットを作ったときの条件（あとで同じ条件に合う問題が増えたら知らせる） */
export type Cond = { u: string[]; s: string; y0: number; y1: number; n: number[]; kw: string };

/** 設問ごとの ○×（o が ○、x が ×） */
export type Mark = 'o' | 'x';

/** 1回の解いた記録。p は自分で入れた点数、q は設問ごとの ○×（付けた設問だけ） */
export type Attempt = { p: number; d: string; t: number | null; m: string; q?: Record<string, Mark> };

/** ○×を付ける設問の名前（設問が見つからない問題は「全体」1つ） */
export const questionsFor = (it: Item): string[] => (it.q && it.q.length ? it.q : ['全体']);

/** ○の割合で点数の目安を出す（0.5点きざみに丸める）。○×が1つもなければ null */
export function scoreFromMarks(marks: Record<string, Mark>, full: number): number | null {
  const v = Object.values(marks);
  if (!v.length) return null;
  const o = v.filter((x) => x === 'o').length;
  return Math.round(((full * o) / v.length) * 2) / 2;
}

/** 採点の帯（SetsApp.tsx の MarkDock）で、○× を付けたあとに進む設問：cur の次から順に見て、まだ付けていないもの。なければ null */
export function nextUnmarked(qs: string[], marks: Record<string, Mark>, cur: string): string | null {
  const at = qs.indexOf(cur);
  return [...qs.slice(at + 1), ...qs.slice(0, at + 1)].find((q) => !marks[q]) ?? null;
}

export type KSet = {
  id: string;
  name: string;
  /** 大問1つの満点（大問ごとの満点は fullOf で出す） */
  full: number;
  cond: Cond;
  /** セットに入っている問題 */
  ids: string[];
  /** 条件には合うが、入れないことにした問題（新しく増えた問題の知らせに出さない） */
  skip: string[];
  /** 問題 → 解いた記録（古い順） */
  rec: Record<string, Attempt[]>;
  /** 「もう一度解く」の印 */
  redo: string[];
  /**
   * 類題 → どの大問（表の問題の id）の類題として解いたか。初めて記録したときに覚え、類題の一覧と問題の画面の「〜の類題」はこれで決める
   * （覚えないと、記録したあとに別の大問の下へ動いてしまう。2026-12-21）。前からの記録で覚えていないものは ruiHomes が推す
   */
  ruiFrom?: Record<string, string>;
  /** 問題 → 消した記録が何回目だったか（消す前の数え方で）。しまった書き込みの番号と記録を合わせるため（inkNo） */
  cut?: Record<string, number[]>;
  createdAt: number;
  updatedAt: number;
};

/** 点数が満点のこの割合より下なら、類題を出す（本人と決めた・2026-12-06） */
export const WEAK_RATIO = 0.6;

const FIRST = ['東大', '京大'];
const SUBJECT_ORDER = ['数学', '物理', '化学', '生物', '地学', '英語', '国語'];

/** 大学の並び：東大・京大を先に、あとは題数の多い順 */
export function univList(items: Item[]): string[] {
  const c = new Map<string, number>();
  for (const it of items) c.set(it.u, (c.get(it.u) ?? 0) + 1);
  return [...c.keys()].sort((a, b) => {
    const fa = FIRST.indexOf(a);
    const fb = FIRST.indexOf(b);
    if (fa !== fb) return (fa < 0 ? 99 : fa) - (fb < 0 ? 99 : fb);
    return (c.get(b) ?? 0) - (c.get(a) ?? 0) || a.localeCompare(b, 'ja');
  });
}

const subjectRank = (s: string) => {
  const i = SUBJECT_ORDER.indexOf(s);
  return i < 0 ? 99 : i;
};

/** 選んだ大学にある科目 */
export function subjectsFor(items: Item[], us: string[]): string[] {
  const set = new Set(items.filter((it) => us.includes(it.u)).map((it) => it.s));
  return [...set].sort((a, b) => subjectRank(a) - subjectRank(b) || a.localeCompare(b, 'ja'));
}

/** 選んだ大学・科目にある年度の範囲 */
export function yearBounds(items: Item[], us: string[], s: string): [number, number] | null {
  const ys = items.filter((it) => us.includes(it.u) && it.s === s).map((it) => it.y);
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
}

/** 選んだ大学・科目にある大問の番号 */
export function daiList(items: Item[], us: string[], s: string): number[] {
  return [...new Set(items.filter((it) => us.includes(it.u) && it.s === s).map((it) => it.n))].sort((a, b) => a - b);
}

/** 大問を選ぶボタンの文字：ふつうは番号だけ。京大数学 2007〜2010 の理系甲（番号は7から。tools/kakoset-lib.mjs）は「甲1」、選択問題のもう一方（名大数学 2007〜2009 の第4問(B)。番号は5。九大化学 2007 の〔7B〕なども同じ）は「4B」 */
export function daiLabel(items: Item[], us: string[], s: string, n: number): string {
  const it = items.find((x) => us.includes(x.u) && x.s === s && x.n === n);
  const m = it?.lab.match(/^理系甲 \D*(\d+)/);
  if (m) return `甲${m[1]}`;
  const b = it?.lab.match(/^(?:第(\d+)問[(（][bB][)）]|〔(\d+)[bB]〕)$/);
  return b ? `${b[1] ?? b[2]}B` : String(n);
}

/** キーワード：空白で区切った語がどれも、内容・キーワード・大学・年度・大問のどこかにあるか（大文字・小文字は区別しない） */
export function matchKw(it: Item, kw: string): boolean {
  const words = kw.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [it.t, (it.kw ?? []).join(' '), it.u, String(it.y), it.lab].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** 条件に合う問題（大学の並び → 年度の新しい順 → 大問の順） */
export function matches(items: Item[], c: Cond): Item[] {
  const us = univList(items);
  return items
    .filter((it) => c.u.includes(it.u) && it.s === c.s && it.y >= c.y0 && it.y <= c.y1 && c.n.includes(it.n) && matchKw(it, c.kw))
    .sort((a, b) => us.indexOf(a.u) - us.indexOf(b.u) || b.y - a.y || a.n - b.n);
}

/**
 * セットの名前の初め（例：東大 物理）。年度は名前に入れない（取り込んだセット「東大 物理」とそろえる。
 * 本人の希望・2026-12-11「年度表示いらん」）
 */
export function defaultName(c: Cond): string {
  return [c.u.join('・'), c.s, c.kw.trim()].filter(Boolean).join(' ');
}

/** 前の付け方の名前（年度入り。例：東大 物理 2010–2026）。前に自動で付いた名前を見分けて直すためだけに使う */
export function yearName(c: Cond): string {
  const years = c.y0 === c.y1 ? `${c.y0}` : `${c.y0}–${c.y1}`;
  return [c.u.join('・'), c.s, years, c.kw.trim()].filter(Boolean).join(' ');
}

/** 大問1つの満点の目安：東大は20点。ほかは大学で違うので50点にしておき、作るときに直してもらう */
export function defaultFull(c: Cond): number {
  return c.u.length > 0 && c.u.every((u) => u === '東大') ? 20 : 50;
}

/** 東大の国語の配点：第1問（現代文）だけ40点。第2問（古文）・第3問（漢文）は20点で、計80点（本人の指示・2026-12-26） */
export const TODAI_KOKUGO_1_FULL = 40;
const TODAI_KOKUGO_1 = /^todaikoku-\d{4}-1$/;

/** その大問の満点。ふつうはセットの「大問1つの満点」。東大の国語の第1問は、セットの満点が東大の初めの20点のままなら40点（自分で変えたセットはその値） */
export function fullOf(set: Pick<KSet, 'full'>, id: string): number {
  return set.full === 20 && TODAI_KOKUGO_1.test(id) ? TODAI_KOKUGO_1_FULL : set.full;
}

/** 設定・作る画面で「第1問は40点」と添えるか：東大の国語で、大問1つの満点が20点のとき */
export const kokugoNote = (c: Cond, full: number): boolean => full === 20 && c.s === '国語' && c.u.includes('東大');

/** いちばん新しい記録 */
export function latest(set: KSet, id: string): Attempt | null {
  const a = set.rec[id];
  return a && a.length ? a[a.length - 1] : null;
}

/** 点数が6割に届かないか、「もう一度解く」の印がある */
export function isWeak(set: KSet, id: string): boolean {
  if (set.redo.includes(id)) return true;
  const l = latest(set, id);
  return !!l && l.p < fullOf(set, id) * WEAK_RATIO;
}

export type GridRow = { key: string; u: string; y: number; cells: (Item | null)[] };
export type Grid = { cols: number[]; rows: GridRow[] };

/**
 * 表に入る問題か：作ったときの条件の大学・科目・年度・大問に入る問題（キーワードは見ない。羅針盤の題名が変わっても表から落ちないように）。
 * それ以外（前に類題の「セットに追加」で足した問題、類題として開いて記録した問題）は表・合計に入れず、「類題」の切り替えのほうに出す
 * （本人の希望・2026-12-17「今のセットに付け加える形は形が汚くなって嫌」）。条件が読めない古いセット（大学・科目・大問が空）は全部を表に入れる
 */
export function inTable(set: KSet, it: Item): boolean {
  const c = set.cond;
  if (!c.u.length || !c.s || !c.n.length) return true;
  return c.u.includes(it.u) && it.s === c.s && it.y >= c.y0 && it.y <= c.y1 && c.n.includes(it.n);
}

/** 表に入っている問題の id（羅針盤から消えた問題は、わからないので表の側に数える） */
export function tableIds(set: KSet, byId: Map<string, Item>): string[] {
  return set.ids.filter((id) => {
    const it = byId.get(id);
    return !it || inTable(set, it);
  });
}

/** 演習記録の表：行は「大学 年度」（大学の並び → 新しい年度が上。本人の希望・2026-12-06）、列は大問の番号。類題は入れない（inTable） */
export function gridOf(set: KSet, byId: Map<string, Item>): Grid {
  const items = set.ids.map((id) => byId.get(id)).filter((x): x is Item => !!x && inTable(set, x));
  const cols = [...new Set(items.map((it) => it.n))].sort((a, b) => a - b);
  const order = [...set.cond.u];
  for (const u of univList(items)) if (!order.includes(u)) order.push(u);
  const rows = new Map<string, GridRow>();
  for (const it of items) {
    const key = `${it.u} ${it.y}`;
    let r = rows.get(key);
    if (!r) {
      r = { key, u: it.u, y: it.y, cells: cols.map(() => null) };
      rows.set(key, r);
    }
    r.cells[cols.indexOf(it.n)] = it;
  }
  return {
    cols,
    rows: [...rows.values()].sort((a, b) => order.indexOf(a.u) - order.indexOf(b.u) || b.y - a.y),
  };
}

/** 初めての記録（表の「初回の結果」。共通テスト過去問演習の得点表と同じ切り替え。2026-12-17） */
export function firstRec(set: KSet, id: string): Attempt | null {
  const a = set.rec[id];
  return a && a.length ? a[0] : null;
}

/**
 * 表の列の見出し：新しい年度の大問の書き方。ただし、番号が列と同じ書き方があればそちらを先に使う
 * （九大化学の6列は、2014 が選択問題の〔5B〕、2013 までは〔6〕なので「〔6〕」と出す）
 */
export function colLabelOf(grid: Grid, i: number): string {
  const labs = grid.rows.map((r) => r.cells[i]?.lab).filter((l): l is string => !!l);
  return labs.find((l) => Number(l.match(/\d+/)?.[0]) === grid.cols[i]) ?? labs[0] ?? `第${grid.cols[i]}問`;
}

/** 行の合計（点数を入れた大問だけ）。入れた大問がなければ null。pick は初回（firstRec）か最新（latest）か */
export function rowTotal(set: KSet, row: GridRow, pick: (set: KSet, id: string) => Attempt | null = latest): { got: number; max: number } | null {
  let got = 0;
  let max = 0;
  for (const it of row.cells) {
    const l = it && pick(set, it.id);
    if (l) {
      got += l.p;
      max += fullOf(set, it.id);
    }
  }
  return max ? { got, max } : null;
}

/** 列（大問の番号）ごとの平均点（点数を入れた大問だけ） */
export function colAverages(set: KSet, grid: Grid): (number | null)[] {
  return grid.cols.map((_, i) => {
    const ps = grid.rows.map((r) => r.cells[i]).flatMap((it) => {
      const l = it && latest(set, it.id);
      return l ? [l.p] : [];
    });
    return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
  });
}

/** セット全体：解いた大問の数と、点数の割合。byId を渡すと表の問題だけ（類題は数えない） */
export function summary(set: KSet, byId?: Map<string, Item>): { solved: number; total: number; ratio: number | null } {
  let got = 0;
  let max = 0;
  let solved = 0;
  const ids = byId ? tableIds(set, byId) : set.ids;
  for (const id of ids) {
    const l = latest(set, id);
    if (l) {
      got += l.p;
      max += fullOf(set, id);
      solved++;
    }
  }
  return { solved, total: ids.length, ratio: solved ? got / max : null };
}

/* ---------- 類題（「過去問｜類題」の「類題」。本人の希望・2026-12-17：表には入れず、元の大問ごとにまとめる） ---------- */

/** いちばん新しい記録で×を付けた設問の名前 */
export function lostQs(set: KSet, id: string): string[] {
  const q = latest(set, id)?.q;
  return q ? Object.keys(q).filter((k) => q[k] === 'x') : [];
}

/** 点を落とした大問：点数が6割に届かない・「もう一度解く」の印がある・いちばん新しい記録に×の設問がある（類題の候補はこの大問から先に選ぶ） */
export const needsRui = (set: KSet, id: string): boolean => isWeak(set, id) || lostQs(set, id).length > 0;

/** 類題を出す大問：解いた大問すべて（点数に関係なく。本人の希望・2026-12-22「大問1、2、3全てに」「満点でも出るように」）と、「もう一度解く」の印の大問 */
export const showsRui = (set: KSet, id: string): boolean => !!latest(set, id) || set.redo.includes(id);

/** YYYY-MM-DD に n 日足す（読めない日付は null） */
export function addDays(day: string, n: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
}

/**
 * 類題の解き直しの時期。claude.ai の「東大過去問 演習記録」の復習問題と同じ決め方（ミスの種類は記録にないので点数で決める）：
 * 満点は済。1回目が9割以上なら14日後に×の設問だけ、9割未満なら7日後に全体。2回目からは9割以上で済。
 * 「もう一度解く」の印があれば済にせず、7日後に全体
 */
export type RuiState =
  | { k: 'todo' }
  | { k: 'due' | 'later'; last: Attempt; next: string; part: '全体' | '×の設問' }
  | { k: 'done'; last: Attempt };

export function ruiState(set: KSet, id: string, day: string): RuiState {
  const list = set.rec[id] ?? [];
  const last = list[list.length - 1];
  if (!last) return { k: 'todo' };
  // 「もう一度解く」の印（点数を付ける画面で6割未満なら初めから付く）：済にせず、7日後に全体
  const redo = set.redo.includes(id);
  const r = last.p / fullOf(set, id) + 1e-9;
  if (!redo && (r >= 1 || (list.length >= 2 && r >= 0.9))) return { k: 'done', last };
  const part = !redo && list.length === 1 && r >= 0.9 ? '×の設問' : '全体';
  const next = addDays(last.d, part === '全体' ? 7 : 14) ?? day;
  return { k: next <= day ? 'due' : 'later', last, next, part };
}

export type RuiRow = { it: Item; st: RuiState };
/** from は元の大問（表の大問）。null は、どの大問の候補にもない類題（前に「セットに追加」で足した問題など） */
export type RuiGroup = { from: Item | null; lost: string[]; list: RuiRow[] };

const FRESH_RANK = (it: Item) => Number(!FIRST.includes(it.u));

/** 類題として持っている問題：表に入らない問題のうち、記録がある・前に足した（ids）もの */
function ownRui(set: KSet, byId: Map<string, Item>): Set<string> {
  const own = new Set<string>();
  for (const id of [...set.ids, ...Object.keys(set.rec)]) {
    const it = byId.get(id);
    if (it && !inTable(set, it) && (set.ids.includes(id) || (set.rec[id] ?? []).length > 0)) own.add(id);
  }
  return own;
}

/** day の時点で類題を出す大問だったか（その日までのいちばん新しい記録が6割未満か、×の設問がある） */
function weakOn(set: KSet, id: string, day: string): boolean {
  const list = (set.rec[id] ?? []).filter((a) => a.d <= day);
  const l = list[list.length - 1];
  return !!l && (l.p < fullOf(set, id) * WEAK_RATIO || Object.values(l.q ?? {}).includes('x'));
}

/**
 * 持っている類題 → 元の大問（表の大問の id）。
 * - 初めて記録したときに覚えた大問（ruiFrom）が表にあれば、それ（あとで点数が変わっても動かない）
 * - 覚えていない類題（2026-12-21 より前の記録・前に「セットに追加」で足した問題）は、近い問題にその類題を持つ表の大問から推す：
 *   類題を初めて記録した日に類題を出していた大問（弱かった大問）→ いま類題を出す大問 → 記録か印のある大問 → まだの大問。
 *   同じなら表の並び（新しい年度が上）で先のもの（まだの大問には類題は出ないので、その下で解いたことはない）
 * - どの大問の近い問題にもない類題は入れない（一覧の「そのほか」）
 */
export function ruiHomes(set: KSet, data: SetsData, byId: Map<string, Item>): Map<string, string> {
  const cells = gridOf(set, byId).rows.flatMap((r) => r.cells.filter((x): x is Item => !!x));
  const inGrid = new Set(cells.map((it) => it.id));
  const out = new Map<string, string>();
  for (const id of ownRui(set, byId)) {
    const saved = set.ruiFrom?.[id];
    if (saved && inGrid.has(saved)) {
      out.set(id, saved);
      continue;
    }
    const first = (set.rec[id] ?? []).map((a) => a.d).sort()[0];
    let best: { from: string; tier: number } | null = null;
    for (const from of cells) {
      if (!(data.sim[from.id] ?? []).some(([sid]) => sid === id)) continue;
      const tier =
        first && weakOn(set, from.id, first) ? 0 : needsRui(set, from.id) ? 1 : latest(set, from.id) || set.redo.includes(from.id) ? 2 : 3;
      if (!best || tier < best.tier) best = { from: from.id, tier };
    }
    if (best) out.set(id, best.from);
  }
  return out;
}

/** まだ覚えていない類題の元の大問（ruiHomes で推したもの）。セットを開いたときに保存して、あとで記録が変わっても動かないようにする */
export function unsavedRuiFrom(set: KSet, data: SetsData, byId: Map<string, Item>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, from] of ruiHomes(set, data, byId)) if (!set.ruiFrom || !(id in set.ruiFrom)) out[id] = from;
  return out;
}

/**
 * 類題の一覧。表の並び（新しい年度が上・大問の順）で、元の大問ごとに羅針盤の近い問題（分析つき。sets.json で計算ずみ）を出す。
 * - 表に入る問題（このセットの範囲の過去問）は候補にしない（まだ解いていない年度を先に見てしまわないように）
 * - 記録がある・前に足した類題は、元の大問（ruiHomes。初めて記録したときの大問）の下に必ず出す。出す大問でなくなっても残す
 * - 出す大問（showsRui：解いた大問すべて。満点でも）には、まだの類題を合わせて each 題になるまで足す（東大・京大 → 近い順）
 * - 1題の類題は1つの大問の下にだけ出す。まだの類題は、点を落とした大問（needsRui）に先に回し、その中では先に来る大問の下
 *   （2026-12-22 に満点の大問にも出すようにしたとき、点を落とした大問の類題が今までと変わらないようにした）
 * - どの大問の候補にもない類題は最後の「そのほか」に
 */
export function ruiGroups(set: KSet, data: SetsData, byId: Map<string, Item>, day: string, each = 3): RuiGroup[] {
  const own = ownRui(set, byId);
  const home = ruiHomes(set, data, byId);
  const mine = new Map<string, string[]>();
  for (const [id, from] of home) mine.set(from, [...(mine.get(from) ?? []), id]);
  const used = new Set<string>(own);
  const row = (it: Item): RuiRow => ({ it, st: ruiState(set, it.id, day) });
  const cells = gridOf(set, byId).rows.flatMap((r) => r.cells.filter((x): x is Item => !!x));
  const lists = new Map<string, { it: Item; score: number }[]>();
  const pick = (from: Item) => {
    const sim = data.sim[from.id] ?? [];
    const score = new Map(sim);
    let list = (mine.get(from.id) ?? []).map((id) => ({ it: byId.get(id) as Item, score: score.get(id) ?? 0 }));
    if (showsRui(set, from.id)) {
      const fresh = sim
        .map(([sid, sc]) => ({ it: byId.get(sid), score: sc }))
        .filter((x): x is { it: Item; score: number } => !!x.it && !inTable(set, x.it) && !used.has(x.it.id))
        .sort((a, b) => FRESH_RANK(a.it) - FRESH_RANK(b.it) || b.score - a.score)
        .slice(0, Math.max(0, each - list.length));
      list = [...list, ...fresh];
    }
    for (const x of list) used.add(x.it.id);
    lists.set(from.id, list);
  };
  for (const from of cells) if (needsRui(set, from.id)) pick(from);
  for (const from of cells) if (!needsRui(set, from.id)) pick(from);
  const out: RuiGroup[] = [];
  for (const from of cells) {
    const list = lists.get(from.id) ?? [];
    if (!list.length) continue;
    list.sort((a, b) => b.score - a.score);
    out.push({ from, lost: lostQs(set, from.id), list: list.map((x) => row(x.it)) });
  }
  const rest = [...own]
    .filter((id) => !home.has(id))
    .map((id) => byId.get(id) as Item)
    .sort((a, b) => FRESH_RANK(a) - FRESH_RANK(b) || a.u.localeCompare(b.u, 'ja') || b.y - a.y || a.n - b.n);
  if (rest.length) out.push({ from: null, lost: [], list: rest.map(row) });
  return out;
}

/**
 * 類題の一覧を年度ごとにまとめる（最初は閉じて年度だけを並べ、押すと開く。本人の希望・2026-12-18）。
 * 並びは ruiGroups のまま（新しい年度が上）。大学が2つ以上のセットだけ見出しに大学も付ける。「そのほか」は最後に1つ。
 */
export type RuiYear = { key: string; label: string; groups: RuiGroup[]; n: number; done: number; due: number };
export function ruiByYear(groups: RuiGroup[]): RuiYear[] {
  const many = new Set(groups.flatMap((g) => (g.from ? [g.from.u] : []))).size > 1;
  const out = new Map<string, RuiYear>();
  for (const g of groups) {
    const key = g.from ? `${g.from.u} ${g.from.y}` : '-';
    let y = out.get(key);
    if (!y) {
      y = { key, label: g.from ? (many ? key : String(g.from.y)) : 'そのほか', groups: [], n: 0, done: 0, due: 0 };
      out.set(key, y);
    }
    y.groups.push(g);
    y.n += g.list.length;
    y.done += g.list.filter((x) => x.st.k !== 'todo').length;
    y.due += g.list.filter((x) => x.st.k === 'due').length;
  }
  return [...out.values()];
}

/** 解き直しの日が来た類題の数（切り替えの「類題」の横に出す） */
export const ruiDue = (groups: RuiGroup[]): number => groups.reduce((n, g) => n + g.list.filter((x) => x.st.k === 'due').length, 0);

/** 作ったあとで羅針盤に増えた、同じ条件に合う問題（入れないことにしたものは除く） */
export function newMatches(set: KSet, items: Item[]): Item[] {
  const have = new Set([...set.ids, ...set.skip]);
  return matches(items, set.cond).filter((it) => !have.has(it.id));
}

/** 点数の書き方（整数ならそのまま、0.5 などは小数1けた） */
export function fmtScore(p: number): string {
  return Number.isInteger(p) ? String(p) : p.toFixed(1);
}

/** かかった時間の書き方（秒 → 「1時間5分」「38分」） */
export function fmtTime(sec: number | null): string {
  if (sec == null) return '';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}分`;
  return `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`;
}

/** 今日の日付（YYYY-MM-DD）。ほかの記録と同じく日本時間の朝4時で区切る（夜中に解いた分が「今日やること」で済みになるように） */
export const today = (now = Date.now()): string => dayKey(now);

/**
 * i 番目（0から）の記録の書き込みが、何番としてしまってあるか。しまった書き込みは記録の回数を番号にしているので、
 * 記録を消すと後ろの記録の番号とずれ、消した回の書き込みが出ていた（2026-12-29 の点検の B1）。消した番号（cut）を飛ばして数える
 */
export function inkNo(cut: number[] | undefined, i: number): number {
  let n = i + 1;
  for (const c of [...new Set(cut ?? [])].sort((a, b) => a - b)) if (c <= n) n++;
  return n;
}

/** 点数として正しいか（0〜満点、0.5刻みまで） */
export function validScore(p: number, full: number): boolean {
  return Number.isFinite(p) && p >= 0 && p <= full && Math.round(p * 2) === p * 2;
}

/* ---------- 過去問 演習記録（汎用）と同じ表示（本人の希望・2026-12-06「点数画面は汎用テンプレートをそのまま流用」） ---------- */

/** 得点率 → 色（10割｜9割台｜8割台｜7割台｜6割台｜5割台 は緑の濃淡、5割未満は要復習のピンク）。汎用テンプレートの shade と同じ */
export function shade(r: number): 'sc5' | 'sc4' | 'sc3' | 'sc2' | 'sc1' | 'sc0' | 'scpk' {
  r += 1e-9;
  return r >= 1 ? 'sc5' : r >= 0.9 ? 'sc4' : r >= 0.8 ? 'sc3' : r >= 0.7 ? 'sc2' : r >= 0.6 ? 'sc1' : r >= 0.5 ? 'sc0' : 'scpk';
}

export type Stats = {
  /** 解いた大問・セットの大問 */
  done: number;
  total: number;
  /** 平均点（解いた大問のいちばん新しい点数）と得点率。解いていなければ null */
  avg: number | null;
  pct: number | null;
  /** 「もう一度解く」の印の数（解き直しがまだ） */
  redo: number;
  /** 次に解く年度（汎用テンプレートと同じ決め方）。なければ null */
  next: number | null;
  /** 演習した年度のうち、まだの大問（「2019 第3問」など） */
  gaps: string[];
};

/** 上の数字（汎用テンプレートの renderSummary と同じ考え方） */
export function statsOf(set: KSet, grid: Grid): Stats {
  let done = 0;
  let total = 0;
  let got = 0;
  let max = 0;
  const solvedRows: GridRow[] = [];
  for (const r of grid.rows) {
    let any = false;
    for (const it of r.cells) {
      if (!it) continue;
      total++;
      const l = latest(set, it.id);
      if (l) {
        done++;
        got += l.p;
        max += fullOf(set, it.id);
        any = true;
      }
    }
    if (any) solvedRows.push(r);
  }
  const gaps = solvedRows.flatMap((r) => r.cells.flatMap((it) => (it && !latest(set, it.id) ? [`${r.key} ${it.lab}`] : [])));
  // 次の年度：古い年度へさかのぼって解いているなら、解いた中でいちばん古い年度の1つ前。そうでなければ、いちばん新しい年度の次。
  // セットにない年度なら、まだ手をつけていない年度のうちいちばん近いもの
  const years = [...new Set(grid.rows.map((r) => r.y))].sort((a, b) => a - b);
  const doneYears = [...new Set(solvedRows.map((r) => r.y))].sort((a, b) => a - b);
  let next: number | null = null;
  if (doneYears.length) {
    const byTime = set.ids
      .map((id) => ({ id, l: latest(set, id) }))
      .filter((x) => x.l)
      .sort((a, b) => (a.l!.d < b.l!.d ? -1 : a.l!.d > b.l!.d ? 1 : 0));
    const yOf = (id: string) => grid.rows.find((r) => r.cells.some((c) => c?.id === id))?.y ?? 0;
    const down = byTime.length > 1 && yOf(byTime[byTime.length - 1].id) < yOf(byTime[0].id);
    const want = down ? doneYears[0] - 1 : doneYears[doneYears.length - 1] + 1;
    const fresh = years.filter((y) => !doneYears.includes(y));
    next = years.includes(want) && fresh.includes(want) ? want : fresh.length ? fresh.reduce((b, y) => (Math.abs(y - want) < Math.abs(b - want) ? y : b)) : null;
  }
  return {
    done,
    total,
    avg: done ? got / done : null,
    pct: done ? got / max : null,
    redo: set.redo.filter((id) => set.ids.includes(id)).length,
    next,
    gaps,
  };
}

/** あとから問題を足したときの条件：大学・大問は合わせ、年度は広げる。キーワードと科目は作ったときのまま */
export function mergeCond(a: Cond, b: Cond): Cond {
  return {
    u: [...a.u, ...b.u.filter((u) => !a.u.includes(u))],
    s: a.s,
    y0: Math.min(a.y0, b.y0),
    y1: Math.max(a.y1, b.y1),
    n: [...new Set([...a.n, ...b.n])].sort((x, y) => x - y),
    kw: a.kw,
  };
}

/**
 * あとから問題を足したとき（条件は merged に広がる）、入れないことにする問題。広がった条件に合うが、選んでいないもの。
 * 覚えないと、離れた年度を足したときに間の年度が「新しい問題」として出る（2026-12-29 の点検の B5）。
 * 足す前から「新しい問題」として出ていたものは、足す画面で外したもの（off）だけ入れる
 */
export function skipAfterAdd(set: KSet, items: Item[], merged: Cond, chosen: string[], off: string[]): string[] {
  const known = new Set([...set.ids, ...set.skip, ...chosen]);
  const fresh = new Set(newMatches(set, items).map((it) => it.id));
  return matches(items, merged)
    .map((it) => it.id)
    .filter((id) => !known.has(id) && (!fresh.has(id) || off.includes(id)));
}

/** 条件に合うか（matches と同じ決め方） */
const inCond = (it: Item, c: Cond) =>
  c.u.includes(it.u) && it.s === c.s && it.y >= c.y0 && it.y <= c.y1 && c.n.includes(it.n) && matchKw(it, c.kw);

/** セットに実際に入っている問題（条件に合うもの。類題で入れた問題は数えない）で、大学と年度をしぼった条件 */
function actualCond(c: Cond, items: Item[]): Cond | null {
  const xs = items.filter((it) => inCond(it, c));
  if (!xs.length) return null;
  const us = new Set(xs.map((it) => it.u));
  const ys = xs.map((it) => it.y);
  return { ...c, u: c.u.filter((u) => us.has(u)), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/**
 * 自動で付けるセットの名前（年度なし。例：東大 物理）。大学は、セットに実際に入っている問題から取る
 * （東大・京大で作っても京大の問題が入らなければ「東大 物理」）。合う問題がなければ打ち込んだ条件のまま（defaultName）
 */
export function autoName(c: Cond, items: Item[]): string {
  return defaultName(actualCond(c, items) ?? c);
}

/** 前に自動で付いた名前（年度入り）。打ち込んだ年度そのままの付け方と、実際の問題の年度の付け方の両方 */
function oldAutoNames(c: Cond, items: Item[]): string[] {
  const a = actualCond(c, items);
  return a ? [yearName(c), yearName(a)] : [yearName(c)];
}

/** 名前が自動で付けた名前のままか（今の付け方か、前の年度入りの付け方）。自分で付けた名前なら false */
export function isAutoName(name: string, c: Cond, items: Item[]): boolean {
  return name === autoName(c, items) || name === defaultName(c) || oldAutoNames(c, items).includes(name);
}

/**
 * 「追加」で問題が増えたときの新しい名前（本人の希望・2026-12-06「追加したら名前も自動変更」）。
 * 名前が自動で付けた名前のままのときだけ付けかえ、自分で付けた名前は変えない（変えないときは null）
 */
export function renamedAfterAdd(name: string, before: Cond, beforeItems: Item[], after: Cond, afterItems: Item[]): string | null {
  if (!isAutoName(name, before, beforeItems)) return null;
  const next = autoName(after, afterItems);
  return next === name ? null : next;
}

/**
 * 前の付け方で自動に付いた名前（年度入り、または実際の問題と大学が合わない名前）を、今の付け方（年度なし）に直したもの。
 * 一覧かセットを開いたときに1回だけ直す（本人の希望・2026-12-11）。自分で付けた名前と、問題を読めていないときは直さない（null）
 */
export function fixedName(name: string, c: Cond, items: Item[]): string | null {
  if (!items.length) return null;
  if (name !== defaultName(c) && !oldAutoNames(c, items).includes(name)) return null;
  const next = autoName(c, items);
  return next === name ? null : next;
}
