/**
 * 過去問セットへの「記録の取り込み」（#/sets/import。docs/KAKOSET.md）。画面と保存から切り離した計算だけ。
 *
 * 取り込むもの：claude.ai のアーティファクト「東大過去問 演習記録」の「サイトへ移す」で出すコードと、
 * チャットで採点したあとに Claude が渡すコード（どちらも同じ形）。本人の希望（2026-12-07「過去問のデータをサイトに移して」）で、
 * 東大の数学・物理・化学の記録を、科目ごとのセット「東大 数学」「東大 物理」「東大 化学」に入れる。
 *
 * コードの形（JSON）：
 *   { "kind": "enshu-kako", "v": 1, "recs": [
 *       { "id": "chem-2001-q1", "s": "化学", "y": 2001, "n": 1, "got": 15, "max": 20, "d": "2026-11-18",
 *         "min": 25.4, "tags": ["単位換算ミス"], "rows": [["Ⅰア", "○"], ["Ⅰイ", "×"]] } ] }
 *   min（かかった分）・tags（間違いの種類）・rows（設問ごとの ○△×）はなくてもよい。
 */
import { daiList, matches, mergeCond, type Attempt, type Cond, type Item, type KSet, type Mark } from './logic';

export const IMPORT_KIND = 'enshu-kako';
/** 取り込む大学（本人の希望・2026-12-07：東大の過去問の記録だけ） */
export const IMPORT_UNIV = '東大';
export const IMPORT_SUBJECTS = ['数学', '物理', '化学'] as const;
/** 東大は大問1つ20点 */
export const IMPORT_FULL = 20;

export type ImportRec = {
  /** 演習記録の記録の id（表示と重なりの確かめに使う。保存はしない） */
  id: string;
  s: string;
  y: number;
  n: number;
  got: number;
  max: number;
  /** 解いた日 YYYY-MM-DD */
  d: string;
  /** かかった分（わからなければ null） */
  min: number | null;
  tags: string[];
  /** 設問の名前と ○・△・× */
  rows: [string, string][];
};

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** 貼りつけたコードを読む。読めないところがあれば、どこが悪いかを書いた Error を投げる */
export function parseImport(text: string): ImportRec[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text.trim());
  } catch {
    throw new Error('コードを読めませんでした。最初の { から最後の } まで、全部貼りつけてください。');
  }
  const o = raw as { kind?: unknown; recs?: unknown };
  const list = Array.isArray(raw) ? raw : o && typeof o === 'object' && Array.isArray(o.recs) ? o.recs : null;
  if (!list || (!Array.isArray(raw) && o.kind !== IMPORT_KIND)) throw new Error('演習記録のコードではないようです。');
  if (!list.length) throw new Error('コードに記録が入っていません。');
  return list.map((x, i) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const where = `${i + 1}件目`;
    const s = typeof r.s === 'string' ? r.s : '';
    const y = num(r.y);
    const n = num(r.n);
    const got = num(r.got);
    const max = num(r.max) ?? IMPORT_FULL;
    const d = typeof r.d === 'string' ? r.d : '';
    if (!s || y == null || n == null) throw new Error(`${where}：科目・年度・大問が読めません。`);
    if (got == null || max <= 0 || got < 0 || got > max) throw new Error(`${where}（${s} ${y} 第${n}問）：点数が読めません。`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`${where}（${s} ${y} 第${n}問）：日付が読めません。`);
    const min = num(r.min);
    const rows = (Array.isArray(r.rows) ? r.rows : [])
      .filter((p): p is [string, string] => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string')
      .map(([q, m]) => [q, m] as [string, string]);
    return {
      id: typeof r.id === 'string' ? r.id : `${s}-${y}-${n}-${i}`,
      s,
      y,
      n,
      got,
      max,
      d,
      min: min != null && min > 0 ? min : null,
      tags: strs(r.tags),
      rows,
    };
  });
}

/** 設問の名前をくらべるための形（全角・半角、Ⅰ と I、空白、かっこの違いをそろえる） */
export function normLabel(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[〔［]/g, '(')
    .replace(/[〕］]/g, ')')
    .toUpperCase();
}

const MARK: Record<string, Mark | undefined> = { '○': 'o', '◯': 'o', '△': 'x', '×': 'x', '✕': 'x' };

/**
 * 設問ごとの ○× を、羅針盤の設問の名前（qs）に合わせる。
 * 全部の設問が qs の別々の名前に合えば qs の名前で、1つでも合わなければ演習記録の名前のまま入れる（記録の一覧ではどちらも出る）。
 * △ は × として入れ、どの設問が △ だったかは partial で返す（メモに書く）
 */
export function mapMarks(rows: [string, string][], qs: string[]): { q: Record<string, Mark>; partial: string[] } {
  const graded = rows.filter(([, m]) => MARK[m.trim()]);
  const partial = graded.filter(([, m]) => m.trim() === '△').map(([q]) => q);
  const byNorm = new Map(qs.map((q) => [normLabel(q), q]));
  const strip = (s: string) => s.replace(/^[IVX]+(?=[^IVX])/, '');
  const target = (q: string): string | undefined => {
    const k = normLabel(q);
    if (byNorm.has(k)) return byNorm.get(k);
    const hit = qs.filter((x) => normLabel(x) === strip(k));
    return hit.length === 1 ? hit[0] : undefined;
  };
  const to = graded.map(([q]) => target(q));
  const fits = to.every((t) => t) && new Set(to).size === to.length;
  const q: Record<string, Mark> = {};
  graded.forEach(([label, m], i) => {
    q[fits ? (to[i] as string) : label.trim()] = MARK[m.trim()] as Mark;
  });
  return { q, partial };
}

/** 1件の記録を、セットの記録（Attempt）にする */
export function toAttempt(r: ImportRec, qs: string[]): Attempt {
  const p = r.max === IMPORT_FULL ? r.got : Math.round(((r.got * IMPORT_FULL) / r.max) * 2) / 2;
  const { q, partial } = mapMarks(r.rows, qs);
  const m = [
    r.tags.join('・'),
    partial.length ? `△ ${partial.join('・')}` : '',
    r.max !== IMPORT_FULL ? `元の点 ${r.got}/${r.max}` : '',
  ]
    .filter(Boolean)
    .join(' ／ ')
    .slice(0, 500);
  const a: Attempt = { p, d: r.d, t: r.min != null ? Math.round(r.min * 60) : null, m };
  if (Object.keys(q).length) a.q = q;
  return a;
}

/** 同じ記録か（もう一度取り込んでも二重にならないように） */
export const sameAttempt = (a: Attempt, b: Attempt) => a.d === b.d && a.p === b.p && (a.t ?? null) === (b.t ?? null);

export type SubjectPlan = {
  s: string;
  name: string;
  /** 前に作ったセット（なければ新しく作る） */
  set: KSet | null;
  cond: Cond;
  /** セットに入れる問題（新しく作るときは全部、前のセットなら足りない分だけ） */
  addIds: string[];
  /** 問題 → 取り込んだあとの記録（変わる問題だけ。日付の古い順） */
  rec: Record<string, Attempt[]>;
  /** 新しく入る記録の数・すでにあって飛ばした数・記録のある大問の数 */
  added: number;
  dup: number;
  problems: number;
  /** 記録のある年度の範囲 */
  years: [number, number];
};

export type ImportPlan = {
  subjects: SubjectPlan[];
  /** 羅針盤に見つからなかった記録（セットに入れられない） */
  missing: ImportRec[];
  /** 東大の数学・物理・化学ではない記録（取り込まない） */
  other: ImportRec[];
};

/** 記録が羅針盤のどの問題か（東大・科目・年度・大問が同じもの） */
export function findItem(items: Item[], r: ImportRec): Item | undefined {
  return items.find((it) => it.u === IMPORT_UNIV && it.s === r.s && it.y === r.y && it.n === r.n);
}

/**
 * 取り込みの計画。科目ごとに、セット「東大 ○○」（同じ名前のセットがあればそこに足す）へ入れる。
 * セットの年度は、記録のいちばん古い年度から羅針盤のいちばん新しい年度まで（これから解く年度も表に出るように）、大問は全部
 */
export function planImport(items: Item[], recs: ImportRec[], sets: KSet[]): ImportPlan {
  const other = recs.filter((r) => !(IMPORT_SUBJECTS as readonly string[]).includes(r.s));
  const missing: ImportRec[] = [];
  const subjects: SubjectPlan[] = [];
  for (const s of IMPORT_SUBJECTS) {
    const mine = recs.filter((r) => r.s === s);
    const found = mine.flatMap((r) => {
      const it = findItem(items, r);
      if (!it) missing.push(r);
      return it ? [{ r, it }] : [];
    });
    if (!found.length) continue;
    const name = `${IMPORT_UNIV} ${s}`;
    // 自分で作ったセットも「東大 物理」の名前になったので（年度なし・2026-12-11）、同じ名前が何個かあれば、
    // 東大だけ・キーワードなしの同じ科目のセットを先に、その中では問題の多いほうを選ぶ
    const set =
      sets
        .filter((x) => x.name === name)
        .map((x) => ({ x, plain: x.cond.s === s && x.cond.u.length === 1 && x.cond.u[0] === IMPORT_UNIV && !x.cond.kw.trim() ? 1 : 0 }))
        .sort((a, b) => b.plain - a.plain || b.x.ids.length - a.x.ids.length)[0]?.x ?? null;
    const all = items.filter((it) => it.u === IMPORT_UNIV && it.s === s);
    const y0 = Math.min(...found.map((f) => f.it.y));
    const y1 = Math.max(...all.map((it) => it.y));
    const want: Cond = { u: [IMPORT_UNIV], s, y0, y1, n: daiList(items, [IMPORT_UNIV], s), kw: '' };
    const cond = set ? mergeCond(set.cond, want) : want;
    const ids = [...new Set([...matches(items, want).map((it) => it.id), ...found.map((f) => f.it.id)])];
    const addIds = set ? ids.filter((id) => !set.ids.includes(id)) : ids;
    const rec: Record<string, Attempt[]> = {};
    let added = 0;
    let dup = 0;
    for (const { r, it } of [...found].sort((a, b) => (a.r.d < b.r.d ? -1 : a.r.d > b.r.d ? 1 : 0))) {
      const list = rec[it.id] ?? [...(set?.rec[it.id] ?? [])];
      const a = toAttempt(r, it.q && it.q.length ? it.q : ['全体']);
      if (list.some((x) => sameAttempt(x, a))) dup++;
      else {
        list.push(a);
        added++;
      }
      rec[it.id] = list;
    }
    // 記録は日付の古い順（同じ日なら前からの順のまま）。何も足さなかった問題は書きかえない
    for (const id of Object.keys(rec)) {
      const before = set?.rec[id] ?? [];
      if (rec[id].length === before.length) delete rec[id];
      else rec[id] = rec[id].map((a, i) => ({ a, i })).sort((x, y) => (x.a.d < y.a.d ? -1 : x.a.d > y.a.d ? 1 : x.i - y.i)).map((x) => x.a);
    }
    const ys = found.map((f) => f.it.y);
    subjects.push({
      s,
      name,
      set,
      cond,
      addIds,
      rec,
      added,
      dup,
      problems: new Set(found.map((f) => f.it.id)).size,
      years: [Math.min(...ys), Math.max(...ys)],
    });
  }
  return { subjects, missing, other };
}
