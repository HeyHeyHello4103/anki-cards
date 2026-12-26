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
 * 冊子のページを縮尺と傾きを直して出しているとき（src/kakoset/pageFit.ts）は、直す前のページを欄の幅いっぱいに出したときの座標にして覚える（fits）。
 * 直すようになる前の書き込みはこの座標なので、そのまま同じ字や図の上に出る。
 */
import type { PageFit } from './pageFit';

export const PW = 2000;
export type Pen = 'k' | 'r' | 'b' | 'y';
export type Tool = Pen | 'e';
export const PENS: Pen[] = ['k', 'r', 'b', 'y'];
export const PEN_COLOR: Record<Pen, string> = { k: '#1D2024', r: '#C8352B', b: '#2A56A6', y: 'rgba(255,212,0,0.45)' };
export const PEN_WIDTH: Record<Pen, number> = { k: 6, r: 6, b: 6, y: 44 };
export const PEN_NAME: Record<Tool, string> = { k: '黒のペン', r: '赤のペン', b: '青のペン', y: '蛍光ペン', e: '消しゴム' };
/**
 * 「読む」は何でも書かない（ペンでも指でもスクロール。本人の希望・2026-12-26「読むのときはアップルペンシル、指によらず読むになるようにして」。
 * 人によっては Apple Pencil だけで指が反応しないため。それまでは「読む」でもペンだけは書けた）。
 * 「書く」は指・マウスでも書ける（ただし fingerScrolls のあいだ、指はスクロール）
 */
export type Mode = 'read' | 'write';
/**
 * 「書く」のとき、指をスクロールにするか（本人の希望・2026-12-24「アップルペンシルが有効な時は指はスクロールになるようにしたい」）。
 * pen：この端末でペン（Apple Pencil など）を使ったことがある。finger：「指でも書く」を押してある
 */
export const fingerScrolls = (mode: Mode, pen: boolean, finger: boolean) => mode === 'write' && pen && !finger;
/** さわったもの（PointerEvent の pointerType）で線を書けるか */
export function canDraw(kind: string, mode: Mode, pen: boolean, finger: boolean): boolean {
  if (mode !== 'write') return false;
  return kind === 'pen' || !(kind === 'touch' && fingerScrolls(mode, pen, finger));
}
/*
 * ペンを離したのを取りこぼしたとき（ご友人の報告・2026-12-26「読むなのにスクロール出来なくなった」。共通テスト過去問演習の src/pen.js と同じ）。
 * ブラウザが「ペンを離した」の知らせ（pointerup・pointercancel）を落とすと、ペンで書いている途中のままになり、
 * 手のひらよけで指のスクロールを止め続けていた（開き直すまで直らない）。指が触れたときに、ペンがもう画面にないとわかれば途中の印を外す。
 */
export const PEN_STALE_MS = 1500;
/**
 * 指が触れたとき、ペンがまだ画面に触れているか。list：触れている点の一覧（TouchEvent.touches）。
 * touchType（iPad の Safari だけにある。ペンは "stylus"）がわかれば、一覧にペンがあるかで決める。
 * わからないブラウザでは、ペンの最後の動き（penAt）から PEN_STALE_MS のあいだだけ触れているとみなす。
 */
export function penStillDown(list: ArrayLike<object>, penAt: number, now: number): boolean {
  let known = false;
  for (const t of Array.from(list)) {
    const kind = (t as { touchType?: unknown }).touchType;
    if (kind === 'stylus') return true;
    if (typeof kind === 'string') known = true;
  }
  return !known && now - penAt < PEN_STALE_MS;
}
/** 保存できる大きさ（JSON の文字数。共通テスト過去問演習と同じ） */
export const INK_MAX = 240000;
/** 消しゴムの半径（座標の単位） */
export const ERASE_R = 26;

/** 1本の線。p は [x, y, x, y, …]（y は段落 a の上端から） */
export type Stroke = { c: Pen; w: number; a: number; t: number; p: number[] };

/**
 * 縮尺と傾きを直したページ：覚えている座標 x・y（y はページの上端から）を、画面では
 * a * x - b * y + dx・b * x + a * y + dy に出す（a = 倍率 × cos、b = 倍率 × sin）
 */
export type Fit = { a: number; b: number; dx: number; dy: number };

/**
 * 紙の左端 left・幅 width（欄の座標）と、紙の上での画像の置き方 f から。
 * edge は、直すようになる前にページの画像のまわりに付いていた枠線の太さ（欄の座標）
 */
export function fitOf(left: number, width: number, f: PageFit, edge = 0): Fit {
  const w0 = width - edge * 2;
  const s = (f.k * width) / w0;
  const t = (f.rot * Math.PI) / 180;
  const a = s * Math.cos(t);
  const b = s * Math.sin(t);
  // 画像の真ん中は、前の出し方で (x0, y0)、今の出し方で (x1, y1)
  const x0 = left + width / 2;
  const y0 = edge + (w0 * f.r) / 2;
  const x1 = left + (f.x + f.k / 2) * width;
  const y1 = (f.y + (f.k * f.r) / 2) * width;
  return { a, b, dx: x1 - a * x0 + b * y0, dy: y1 - b * x0 - a * y0 };
}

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

/** 線の点を、いま画面に出す座標にする（y は段落の上端から。縮尺と傾きを直したページの上の線だけ変わる） */
export function placed(s: Pick<Stroke, 'a' | 'p'>, fits: (Fit | null)[]): number[] {
  const f = fits[s.a];
  if (!f) return s.p;
  const p = s.p;
  return p.map((v, i) => (i % 2 ? f.b * p[i - 1] + f.a * v + f.dy : f.a * v - f.b * p[i + 1] + f.dx));
}

/** placed の逆：画面に出ている座標から、覚える座標にする */
function unplaced(p: number[], f: Fit | null | undefined): number[] {
  if (!f) return p;
  const d = f.a * f.a + f.b * f.b;
  return p.map((v, i) => {
    const x = (i % 2 ? p[i - 1] : v) - f.dx;
    const y = (i % 2 ? v : p[i + 1]) - f.dy;
    return (i % 2 ? f.a * y - f.b * x : f.a * x + f.b * y) / d;
  });
}

/** 欄の上端からの座標で書いた線を、段落に結びつけた形にする */
export function anchorStroke(c: Pen, w: number, abs: number[], tops: number[], fits: (Fit | null)[] = []): Stroke {
  const a = pickAnchor(tops, abs[1]);
  const t = a >= 0 ? tops[a] : 0;
  const p = abs.map((v, i) => (i % 2 ? v - t : v));
  return { c, w, a, t: Math.round(t), p: unplaced(p, fits[a]).map((v) => Math.round(v)) };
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
