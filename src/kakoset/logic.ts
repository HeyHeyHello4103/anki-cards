/**
 * 過去問セット（#/sets。docs/KAKOSET.md）の計算。画面とデータの保存からは切り離して、テストできるようにしている。
 */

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

export type KSet = {
  id: string;
  name: string;
  /** 大問1つの満点 */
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

/** いちばん新しい記録 */
export function latest(set: KSet, id: string): Attempt | null {
  const a = set.rec[id];
  return a && a.length ? a[a.length - 1] : null;
}

/** 点数が6割に届かないか、「もう一度解く」の印がある */
export function isWeak(set: KSet, id: string): boolean {
  if (set.redo.includes(id)) return true;
  const l = latest(set, id);
  return !!l && l.p < set.full * WEAK_RATIO;
}

export type GridRow = { key: string; u: string; y: number; cells: (Item | null)[] };
export type Grid = { cols: number[]; rows: GridRow[] };

/** 演習記録の表：行は「大学 年度」（大学の並び → 新しい年度が上。本人の希望・2026-12-06）、列は大問の番号 */
export function gridOf(set: KSet, byId: Map<string, Item>): Grid {
  const items = set.ids.map((id) => byId.get(id)).filter((x): x is Item => !!x);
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

/** 行の合計（点数を入れた大問だけ）。入れた大問がなければ null */
export function rowTotal(set: KSet, row: GridRow): { got: number; max: number } | null {
  let got = 0;
  let n = 0;
  for (const it of row.cells) {
    const l = it && latest(set, it.id);
    if (l) {
      got += l.p;
      n++;
    }
  }
  return n ? { got, max: n * set.full } : null;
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

/** セット全体：解いた大問の数と、点数の割合 */
export function summary(set: KSet): { solved: number; total: number; ratio: number | null } {
  let got = 0;
  let solved = 0;
  for (const id of set.ids) {
    const l = latest(set, id);
    if (l) {
      got += l.p;
      solved++;
    }
  }
  return { solved, total: set.ids.length, ratio: solved ? got / (solved * set.full) : null };
}

export type Suggestion = { from: Item; list: { it: Item; score: number; inSet: boolean; solved: boolean }[] };

/**
 * 類題：点数が6割に届かないか「もう一度解く」の印がある、東大・京大の物理・化学の大問ごとに。
 * 候補は分析のある問題（sets.json で計算ずみ）。まだ解いていない問題 → 東大・京大 → 近い順に、each 個まで。
 */
export function suggestions(set: KSet, data: SetsData, byId: Map<string, Item>, each = 4): Suggestion[] {
  const out: Suggestion[] = [];
  for (const id of set.ids) {
    const sim = data.sim[id];
    const from = byId.get(id);
    if (!sim || !from || !isWeak(set, id)) continue;
    const list = sim
      .map(([sid, score]) => {
        const it = byId.get(sid);
        return it ? { it, score, inSet: set.ids.includes(sid), solved: !!latest(set, sid) } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort(
        (a, b) =>
          Number(a.solved) - Number(b.solved) ||
          Number(!FIRST.includes(a.it.u)) - Number(!FIRST.includes(b.it.u)) ||
          b.score - a.score,
      )
      .slice(0, each);
    if (list.length) out.push({ from, list });
  }
  return out;
}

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

/** 今日の日付（端末の時刻で YYYY-MM-DD） */
export function today(now = new Date()): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** 点数として正しいか（0〜満点、0.5刻みまで） */
export function validScore(p: number, full: number): boolean {
  return Number.isFinite(p) && p >= 0 && p <= full && Math.round(p * 2) === p * 2;
}

/* ---------- 過去問 演習記録（汎用）と同じ表示（本人の希望・2026-12-06「点数画面は汎用テンプレートをそのまま流用」） ---------- */

/** 得点率 → 色（10割｜9割台｜8割台｜7割台｜6割台｜5割台 は緑の濃淡、5割未満は要復習のピンク）。汎用テンプレートの shade と同じ */
export function shade(r: number): 'g5' | 'g4' | 'g3' | 'g2' | 'g1' | 'g0' | 'pk' {
  r += 1e-9;
  return r >= 1 ? 'g5' : r >= 0.9 ? 'g4' : r >= 0.8 ? 'g3' : r >= 0.7 ? 'g2' : r >= 0.6 ? 'g1' : r >= 0.5 ? 'g0' : 'pk';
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
    pct: done ? got / (done * set.full) : null,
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
