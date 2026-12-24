/**
 * 過去問セットの問題文への書き込み（手書き）の計算（画面は src/kakoset/Ink.tsx、保存は src/kakoset/inkStore.ts）。
 * 共通テスト過去問演習のサイトの書き込みと同じ考え（本人の希望・2026-12-09「共通テストと同様に書き込み機能を」）。
 *
 * 座標は、問題文の欄の幅を PW（2000）とした値。幅の違う画面でも、同じ割合の場所に出る。
 * 問題文は画像ではなく文字なので、図の読み込みや「図の文字での説明」の開け閉めで下の段落の位置が動く。
 * そこで1本の線を、書き始めた所のすぐ上にある段落（見出し・段落・図。anchors）に結びつけ、
 * その段落の上端からの位置で覚える（a：段落の番号、t：書いたときのその段落の上端。段落が見つからないときは t を使う）。
 * 画面の幅が大きく変わると文字の折り返しが変わるので、段落の中ではずれることがある。
 *
 * 冊子のページを縮尺をそろえて出しているとき（src/kakoset/pageFit.ts）は、ページを欄の幅いっぱいに引き伸ばしたときの座標に直して覚える（fits）。
 * 縮尺をそろえる前（2026-12-23 まで）の書き込みはこの座標なので、そのまま同じ字や図の上に出る。
 */

export const PW = 2000;
export type Pen = 'k' | 'r' | 'b' | 'y';
export type Tool = Pen | 'e';
export const PENS: Pen[] = ['k', 'r', 'b', 'y'];
export const PEN_COLOR: Record<Pen, string> = { k: '#1D2024', r: '#C8352B', b: '#2A56A6', y: 'rgba(255,212,0,0.45)' };
export const PEN_WIDTH: Record<Pen, number> = { k: 6, r: 6, b: 6, y: 44 };
export const PEN_NAME: Record<Tool, string> = { k: '黒のペン', r: '赤のペン', b: '青のペン', y: '蛍光ペン', e: '消しゴム' };
/** 「読む」はペンだけが書ける。「書く」は指・マウスでも書ける（ただし fingerScrolls のあいだ、指はスクロール） */
export type Mode = 'read' | 'write';
/**
 * 「書く」のとき、指をスクロールにするか（本人の希望・2026-12-24「アップルペンシルが有効な時は指はスクロールになるようにしたい」）。
 * pen：この端末でペン（Apple Pencil など）を使ったことがある。finger：「指でも書く」を押してある
 */
export const fingerScrolls = (mode: Mode, pen: boolean, finger: boolean) => mode === 'write' && pen && !finger;
/** さわったもの（PointerEvent の pointerType）で線を書けるか */
export function canDraw(kind: string, mode: Mode, pen: boolean, finger: boolean): boolean {
  if (kind === 'pen') return true;
  return mode === 'write' && !(kind === 'touch' && fingerScrolls(mode, pen, finger));
}
/** 保存できる大きさ（JSON の文字数。共通テスト過去問演習と同じ） */
export const INK_MAX = 240000;
/** 消しゴムの半径（座標の単位） */
export const ERASE_R = 26;

/** 1本の線。p は [x, y, x, y, …]（y は段落 a の上端から） */
export type Stroke = { c: Pen; w: number; a: number; t: number; p: number[] };

/** 縮尺をそろえたページ：覚えている座標 x・y（ページの上端から）を、画面では x * k + dx・y * k に出す */
export type Fit = { k: number; dx: number };

/** ページの画像の枠（left・width は欄の座標）と、枠の幅を 1 としたときの画像の幅 k・左端 m から */
export const fitOf = (left: number, width: number, k: number, m: number): Fit => ({ k, dx: left + m * width - left * k });

const isPen = (c: unknown): c is Pen => c === 'k' || c === 'r' || c === 'b' || c === 'y';

/** 保存した形を読む（形の合わない線は捨てる） */
export function cleanStrokes(v: unknown): Stroke[] {
  if (!Array.isArray(v)) return [];
  const out: Stroke[] = [];
  for (const s of v) {
    if (!s || typeof s !== 'object') continue;
    const o = s as Record<string, unknown>;
    if (!isPen(o.c) || !Array.isArray(o.p) || o.p.length < 2) continue;
    const p = o.p.filter((x): x is number => typeof x === 'number' && isFinite(x));
    if (p.length !== o.p.length || p.length % 2) continue;
    out.push({
      c: o.c,
      w: typeof o.w === 'number' && o.w > 0 ? o.w : PEN_WIDTH[o.c],
      a: typeof o.a === 'number' && Number.isInteger(o.a) ? o.a : -1,
      t: typeof o.t === 'number' && isFinite(o.t) ? o.t : 0,
      p,
    });
  }
  return out;
}

/** y（欄の上端から）のすぐ上にある段落の番号。tops は段落の上端（欄の上端から。上から順）。どれより上なら -1 */
export function pickAnchor(tops: number[], y: number): number {
  let a = -1;
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] <= y) a = i;
    else break;
  }
  return a;
}

/** 線の y のずれ（今の段落の上端。段落が見つからなければ書いたときの上端） */
export function offsetOf(s: Pick<Stroke, 'a' | 't'>, tops: number[]): number {
  return s.a >= 0 && s.a < tops.length ? tops[s.a] : s.t;
}

const fitAt = (a: number, fits: (Fit | null)[]): Fit => fits[a] ?? { k: 1, dx: 0 };

/** 線の点を、いま画面に出す座標にする（y は段落の上端から。縮尺をそろえたページの上の線だけ変わる） */
export function placed(s: Pick<Stroke, 'a' | 'p'>, fits: (Fit | null)[]): number[] {
  if (!fits[s.a]) return s.p;
  const f = fitAt(s.a, fits);
  return s.p.map((v, i) => (i % 2 ? v * f.k : v * f.k + f.dx));
}

/** 欄の上端からの座標で書いた線を、段落に結びつけた形にする */
export function anchorStroke(c: Pen, w: number, abs: number[], tops: number[], fits: (Fit | null)[] = []): Stroke {
  const a = pickAnchor(tops, abs[1]);
  const t = a >= 0 ? tops[a] : 0;
  const f = fitAt(a, fits);
  const r = (x: number) => Math.round(x);
  return { c, w, a, t: r(t), p: abs.map((v, i) => (i % 2 ? r((v - t) / f.k) : r((v - f.dx) / f.k))) };
}

/** 消しゴムが線に触れたか（pt は欄の上端からの座標）。点と点の間の線分も見る（速く書いた線は点がまばらなので） */
export function touches(s: Stroke, tops: number[], pt: [number, number], r = ERASE_R, fits: (Fit | null)[] = []): boolean {
  const dy = offsetOf(s, tops);
  const r2 = r * r;
  const px = pt[0];
  const py = pt[1] - dy;
  const p = placed(s, fits);
  const near = (x: number, y: number) => (x - px) * (x - px) + (y - py) * (y - py) < r2;
  if (near(p[0], p[1])) return true;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2];
    const ay = p[i - 1];
    const vx = p[i] - ax;
    const vy = p[i + 1] - ay;
    const l2 = vx * vx + vy * vy;
    const k = l2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
    if (near(ax + vx * k, ay + vy * k)) return true;
  }
  return false;
}

/** 保存する中身の大きさ（JSON の文字数） */
export const inkSize = (s: Stroke[]) => JSON.stringify(s).length;

/** 前の回の書き込みのしるし（記録の回数）を読む */
export function cleanArch(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x > 0))].sort((a, b) => a - b);
}
