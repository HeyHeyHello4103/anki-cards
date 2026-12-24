/**
 * 冊子しかない問題（阪大・名大・東北大の物理）のページ画像を、1つの問題の中で同じ縮尺にそろえる。
 *
 * ページ画像は、スキャンした冊子のページから、余白を1枚ずつ切り落として作ってある（どのページも同じ解像度）。
 * どれも欄の幅いっぱいに出すと、図しかないページが大きく引き伸ばされ、ページごとに字や図の大きさが変わる
 * （本人の指摘・2026-12-23「阪大2012なんか問題用紙変なことになっとる」）。
 * そこで、中身（字と図）のいちばん広いページを欄の幅に合わせ、ほかのページも同じ倍率で、紙の真ん中に出す。
 *
 * スキャンの小さな汚れが紙の端にあると、余白が切り落とされずに残っている。汚れは中身の幅に数えない。
 */

/** ページ画像の大きさと、中身の左端・右端（画像の画素） */
export type PageSize = { w: number; h: number; x0: number; x1: number };
/** 紙の幅を 1 としたときの、画像の幅（k）と左端（m） */
export type PageFit = { k: number; m: number };

/** これより暗い画素を、字や図とみなす（ページ画像を作ったときの値と同じ） */
const DARK = 170;
/** 中身のまわりに残す余白（画素。ページ画像を作ったときの値と同じ） */
const PAD = 12;
/** 汚れとみなす点の大きさ（画素）。字はこれより大きい */
const SPECK = 4;
/** 汚れとみなすのは、ほかの字や図から幅のこの割合より離れているものだけ */
const GAP = 0.04;

/**
 * 中身の左端・右端。端のほうに、ほかから離れて小さな点だけがあれば、汚れとして除く。
 * 迷うもの（字や線くらいの大きさのもの、中身に近いもの）は除かない
 */
export function contentX(rgba: ArrayLike<number>, w: number, h: number): { x0: number; x1: number } {
  // 列ごとの、続いている暗い画素のいちばん長い数（0 なら何もない列）
  const run = new Uint32Array(w);
  const dark = new Uint8Array(w * h);
  const cur = new Uint32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] < DARK) {
        dark[y * w + x] = 1;
        if (++cur[x] > run[x]) run[x] = cur[x];
      } else cur[x] = 0;
    }
  // 横に離れたかたまりに分ける
  const gap = Math.max(1, Math.round(w * GAP));
  const parts: [number, number][] = [];
  for (let x = 0; x < w; x++) {
    if (!run[x]) continue;
    const last = parts[parts.length - 1];
    if (last && x - last[1] <= gap) last[1] = x;
    else parts.push([x, x]);
  }
  const isSpeck = ([a, b]: [number, number]) => {
    for (let x = a; x <= b; x++) if (run[x] > SPECK) return false;
    for (let y = 0; y < h; y++)
      for (let x = a, n = 0; x <= b; x++) {
        n = dark[y * w + x] ? n + 1 : 0;
        if (n > SPECK) return false;
      }
    return true;
  };
  let i = 0;
  let j = parts.length - 1;
  while (i <= j && isSpeck(parts[i])) i++;
  while (j > i && isSpeck(parts[j])) j--;
  if (i > j) return { x0: 0, x1: w };
  return { x0: Math.max(0, parts[i][0] - PAD), x1: Math.min(w, parts[j][1] + 1 + PAD) };
}

/** 1つの問題のページを同じ縮尺で出すときの、それぞれの画像の幅と左端（読めなかったページは null） */
export function fitPages(pages: (PageSize | null)[]): (PageFit | null)[] {
  const base = Math.max(0, ...pages.map((p) => (p ? p.x1 - p.x0 : 0)));
  return pages.map((p) => (p && base ? { k: p.w / base, m: (1 - (p.x0 + p.x1) / base) / 2 } : null));
}

/** 画像（blob: の URL）を読んで大きさを測る。画素を読めない端末では、画像の幅を中身の幅とみなす */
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
    return { w, h, ...contentX(ctx.getImageData(0, 0, w, h).data, w, h) };
  } catch {
    return { w, h, x0: 0, x1: w };
  }
}
