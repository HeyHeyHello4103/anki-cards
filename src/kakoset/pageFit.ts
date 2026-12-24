/**
 * 冊子のページ画像の、スキャンの傾き・紙の端の汚れ・ページごとの縮尺の違いを、出すときに直す（画像のデータは変えない）。
 *
 * ページ画像は、スキャンした冊子のページから作ってある。阪大・名大・東北大の物理は、同じ解像度のページから余白を1枚ずつ切り落とした画像なので、
 * どれも欄の幅いっぱいに出すと、図しかないページが大きく引き伸ばされていた（本人の指摘・2026-12-23「阪大2012なんか問題用紙変なことになっとる」）。
 * また、紙が少し傾いていたり、紙の端の線や汚れが中身とみなされて右に余白が残っていたりした（同・2026-12-24「斜めってたり右の隙間が多かったりする」）。
 *
 * 1. 字の行がいちばんそろう向きを探し、傾きを測る（skewOf）
 * 2. 傾きを戻したうえで、紙の端の線と小さな点を除いた、中身（字と図）の範囲を測る（contentOf）
 * 3. 中身を白い紙の真ん中に置く。同じ解像度のページなら、いちばん幅の広いページに合わせて同じ倍率にする（fitPages）
 * 4. 紙の外に出てしまう書き込み（前に、右の余白に書いた計算など）があるページは、それも入るまで紙を広げる（fitPages）
 *
 * 迷うものは中身に入れる（字や図が欠けないように）。除いたものも、図の拡大（src/lib/zoom.ts）では元の画像のとおり全部見える。
 */

/** 白黒の画像（1 が黒） */
export type Bits = { d: Uint8Array; w: number; h: number };
/** 範囲（画素。傾きを戻した画像の左上から） */
export type Box = { x0: number; x1: number; y0: number; y1: number };
/** ページ画像の大きさ・傾きを戻す角度（度。右回りが正）・中身の範囲 */
export type PageSize = { w: number; h: number; rot: number; box: Box };
/** 紙（白い枠）の幅を 1 としたときの、画像の幅 k・回す前の左端 x と上端 y・紙の高さ h、傾きを戻す角度 rot（画像の真ん中が中心）、画像の縦横比 r（高さ÷幅） */
export type PageFit = { k: number; x: number; y: number; h: number; rot: number; r: number };
/** ページの上の書き込みの点 [x, y, x, y, …]（画像の幅を 1 とした、画像の左上からの位置） */
export type PageInk = number[];

/** これより暗い画素を、字や図とみなす（ページ画像を作ったときの値と同じ） */
const DARK = 170;
/** 中身のまわりに残す余白（画素。ページ画像を作ったときの値と同じ） */
const PAD = 12;
/** 縦横ともこれより小さい（細い）ものは、汚れか、線の切れはしかもしれない（字の画はこれより大きい） */
const SMALL = 8;
/** 中身からこれだけ離れていれば、細いものを中身に数えない（画像の幅に対する割合） */
const FAR = 0.04;
/** 傾きを探す範囲（度） */
const MAX_SKEW = 3;

const rad = (deg: number) => (deg * Math.PI) / 180;

export function toBits(rgba: ArrayLike<number>, w: number, h: number): Bits {
  const d = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i++, j += 4) if (0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2] < DARK) d[i] = 1;
  return { d, w, h };
}

/**
 * 字の行の傾き（度。右下がりが正）。字の上の端の点を、いろいろな向きに行へまとめ、いちばん行がはっきり分かれる向きを選ぶ。
 * 行がはっきりしないページ（図だけのページなど）や、傾きがごくわずかなページは 0
 */
export function skewOf({ d, w, h }: Bits): number {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 1; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[y * w + x] && !d[(y - 1) * w + x]) {
        xs.push(x - w / 2);
        ys.push(y);
      }
  if (xs.length < 300) return 0;
  const off = Math.ceil(w * Math.tan(rad(MAX_SKEW))) + 2;
  const score = (deg: number) => {
    const rows = new Float64Array(h + off * 2);
    const t = Math.tan(rad(deg));
    for (let i = 0; i < xs.length; i++) {
      const v = ys[i] - xs[i] * t + off;
      const k = Math.floor(v);
      rows[k] += 1 - (v - k);
      rows[k + 1] += v - k;
    }
    // となりの行といっしょに数える（字の上の端は、同じ行でも 1〜2 画素ちらばるので）
    let s = 0;
    for (let k = 1; k < rows.length - 1; k++) s += (rows[k - 1] + rows[k] * 2 + rows[k + 1]) ** 2;
    return s;
  };
  const around = (from: number, to: number, step: number) => {
    const list: [number, number][] = [];
    for (let a = from; a <= to + 1e-9; a += step) list.push([a, score(a)]);
    return list;
  };
  const best = (list: [number, number][]) => list.reduce((a, b) => (b[1] > a[1] ? b : a));
  const wide = around(-MAX_SKEW, MAX_SKEW, 0.2);
  const rough = best(wide);
  const fine = best(around(rough[0] - 0.2, rough[0] + 0.2, 0.04));
  const mid = wide.map((x) => x[1]).sort((a, b) => a - b)[wide.length >> 1];
  if (Math.abs(rough[0]) > MAX_SKEW - 0.3 || fine[1] < mid * 1.3 || Math.abs(fine[0]) < 0.15 || fine[1] < score(0) * 1.03) return 0;
  return Math.round(fine[0] * 100) / 100;
}

/** 真ん中を中心に deg 度（右回りが正）回した画像。はみ出さないよう、まわりを pad 画素ずつ広げる */
export function turn({ d, w, h }: Bits, deg: number): Bits & { pad: number } {
  if (!deg) return { d, w, h, pad: 0 };
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  const pad = Math.ceil((Math.max(w, h) / 2) * Math.abs(s)) + 1;
  const W = w + pad * 2;
  const H = h + pad * 2;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - W / 2;
      const dy = y + 0.5 - H / 2;
      const sx = Math.floor(dx * c + dy * s + w / 2);
      const sy = Math.floor(-dx * s + dy * c + h / 2);
      if (sx >= 0 && sx < w && sy >= 0 && sy < h && d[sy * w + sx]) out[y * W + x] = 1;
    }
  return { d: out, w: W, h: H, pad };
}

/** つながった黒い画素のかたまりごとの範囲（x1・y1 は含まない） */
function blobs({ d, w, h }: Bits): Box[] {
  const seen = new Uint8Array(w * h);
  const out: Box[] = [];
  const st: number[] = [];
  for (let i = 0; i < d.length; i++) {
    if (!d[i] || seen[i]) continue;
    const b = { x0: w, x1: 0, y0: h, y1: 0 };
    seen[i] = 1;
    st.push(i);
    while (st.length) {
      const p = st.pop() as number;
      const x = p % w;
      const y = (p - x) / w;
      if (x < b.x0) b.x0 = x;
      if (x >= b.x1) b.x1 = x + 1;
      if (y < b.y0) b.y0 = y;
      if (y >= b.y1) b.y1 = y + 1;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
          const q = v * w + u;
          if (d[q] && !seen[q]) {
            seen[q] = 1;
            st.push(q);
          }
        }
    }
    out.push(b);
  }
  return out;
}

/**
 * 中身（字と図）の範囲。字や図とはっきりわかる大きさのものを全部含む範囲をとり、近くにある細いもの・小さいものを足す。
 * 離れてある細い縦の線（スキャンに写った紙の端）と点（汚れ）は入れない。
 * ただし中身が狭いページ（図だけのページなど）では、離れた縦の線も図の一部かもしれないので入れる。何もなければ null
 */
export function contentOf(b: Bits): Box | null {
  const all = blobs(b);
  const isBig = (p: Box) => (p.x1 - p.x0 > SMALL && p.y1 - p.y0 > SMALL) || p.x1 - p.x0 > SMALL * 3;
  const big = all.filter(isBig);
  if (!big.length) return null;
  const r = { x0: b.w, x1: 0, y0: b.h, y1: 0 };
  const add = (p: Box) => {
    r.x0 = Math.min(r.x0, p.x0);
    r.x1 = Math.max(r.x1, p.x1);
    r.y0 = Math.min(r.y0, p.y0);
    r.y1 = Math.max(r.y1, p.y1);
  };
  big.forEach(add);
  const far = b.w * FAR;
  const narrow = r.x1 - r.x0 < b.w * 0.45;
  let rest = all.filter((p) => !isBig(p) && (p.x1 - p.x0 > 2 || p.y1 - p.y0 > 2));
  if (narrow) rest.filter((p) => p.y1 - p.y0 > SMALL).forEach(add);
  // 点線のように、細いものが中身から続いていれば、その先まで足す
  for (;;) {
    const c = { x0: r.x0 - far, x1: r.x1 + far, y0: r.y0 - far, y1: r.y1 + far };
    const near = (p: Box) => p.x1 > c.x0 && p.x0 < c.x1 && p.y1 > c.y0 && p.y0 < c.y1;
    const got = rest.filter(near);
    if (!got.length) return r;
    rest = rest.filter((p) => !near(p));
    got.forEach(add);
  }
}

/** 測れないページ：画像の全体を中身とみなす（まわりの余白は足さない） */
const whole = (w: number, h: number): PageSize => ({ w, h, rot: 0, box: { x0: PAD, x1: w - PAD, y0: PAD, y1: h - PAD } });

/** 画素から、傾きと中身の範囲を測る */
export function readPage(rgba: ArrayLike<number>, w: number, h: number): PageSize {
  const bits = toBits(rgba, w, h);
  const rot = -skewOf(bits) || 0;
  const t = turn(bits, rot);
  const b = contentOf(t);
  if (!b) return whole(w, h);
  const o = t.pad;
  return { w, h, rot, box: { x0: b.x0 - o, x1: b.x1 - o, y0: b.y0 - o, y1: b.y1 - o } };
}

/** 同じ解像度かどうかわからない冊子で、中身を紙の幅いっぱいに広げる倍率の上限（これより大きくなるページは、今までの倍率のまま） */
const MAX_UP = 1.4;

/**
 * 1つの問題のページの出し方（読めなかったページは null）。
 * same：どのページも同じ解像度の画像（阪大・名大・東北大の物理）。いちばん幅の広いページに合わせて、同じ倍率で出す。
 * same でないとき（ほかの大学の冊子）は、ページごとに中身を紙の幅いっぱいにする
 */
export function fitPages(pages: (PageSize | null)[], same = true, ink: (PageInk | undefined)[] = []): (PageFit | null)[] {
  const box = pages.map((p) => (p ? { x0: p.box.x0 - PAD, x1: p.box.x1 + PAD, y0: p.box.y0 - PAD, y1: p.box.y1 + PAD } : null));
  // 書き込みの点を、傾きを戻した画像の上の位置に（画像の外の点は、画像の端に）
  const pts = pages.map((p, i) => {
    const q = (p && ink[i]) || [];
    const out: [number, number][] = [];
    if (!p) return out;
    const c = Math.cos(rad(p.rot));
    const s = Math.sin(rad(p.rot));
    for (let j = 0; j + 1 < q.length; j += 2) {
      const dx = Math.min(p.w, Math.max(0, q[j] * p.w)) - p.w / 2;
      const dy = Math.min(p.h, Math.max(0, q[j + 1] * p.w)) - p.h / 2;
      out.push([dx * c - dy * s + p.w / 2, dx * s + dy * c + p.h / 2]);
    }
    return out;
  });
  const width = (b: Box | null) => (b ? b.x1 - b.x0 : 0);
  const bases = () => {
    const max = Math.max(0, ...box.map(width));
    return pages.map((p, i) => (!p ? 0 : same ? max : p.w / width(box[i]) > MAX_UP ? p.w : width(box[i])));
  };
  let base = bases();
  // 紙を広げると、ほかのページの紙の端も動くので、全部おさまるまでくり返す
  for (let n = 0; n < 5; n++) {
    let grown = false;
    box.forEach((b, i) => {
      if (!b) return;
      const mid = (b.x0 + b.x1) / 2;
      const [l, r, t, u] = [mid - base[i] / 2, mid + base[i] / 2, b.y0, b.y1];
      for (const [x, y] of pts[i]) {
        if (x < l) b.x0 = Math.min(b.x0, x - PAD);
        if (x > r) b.x1 = Math.max(b.x1, x + PAD);
        if (y < t) b.y0 = Math.min(b.y0, y - PAD);
        if (y > u) b.y1 = Math.max(b.y1, y + PAD);
        if (x < l || x > r || y < t || y > u) grown = true;
      }
    });
    if (!grown) break;
    base = bases();
  }
  return pages.map((p, i) => {
    const b = box[i];
    if (!p || !b) return null;
    const w = base[i];
    return { k: p.w / w, x: 0.5 - (b.x0 + b.x1) / 2 / w, y: -b.y0 / w, h: (b.y1 - b.y0) / w, rot: p.rot, r: p.h / p.w };
  });
}

/** 画像（blob: の URL）を読んで、傾きと中身を測る。画素を読めない端末では、画像をそのまま中身とみなす */
export async function measurePage(src: string): Promise<PageSize> {
  const img = new Image();
  await new Promise((ok, ng) => {
    img.onload = ok;
    img.onerror = ng;
    img.src = src;
  });
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0);
    return readPage(ctx.getImageData(0, 0, w, h).data, w, h);
  } catch {
    return whole(w, h);
  }
}
