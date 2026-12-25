/**
 * 冊子のページ画像の、スキャンの傾き・紙の端の汚れ・ページごとの縮尺の違いを、出すときに直す（画像のデータは変えない）。
 *
 * ページ画像は、スキャンした冊子のページから余白を1枚ずつ切り落として作ってある。どれも欄の幅いっぱいに出すと、
 * 図しかないページが大きく引き伸ばされていた（本人の指摘・2026-12-23「阪大2012なんか問題用紙変なことになっとる」）。
 * また、紙が少し傾いていたり、紙の端の線や汚れが中身とみなされて右に余白が残っていたりした（同・2026-12-24「斜めってたり右の隙間が多かったりする」）。
 * 大学や年度ごとの決め打ちはせず、どの画像も同じ測り方で直す（全部のページの点検は src/kakoset/PageCheck.tsx）。
 *
 * 1. 字の行がいちばんそろう向きを探し、傾きを測る（skewOf）
 * 2. 傾きを戻したうえで、紙の端の線と小さな点を除いた、中身（字と図）の範囲を測る（contentOf）
 * 3. 中身を白い紙の真ん中に置く。1つの問題の中では、いちばん幅の広いページに合わせて、字の大きさをそろえる（fitPages）
 * 4. 紙の外に出てしまう書き込み（前に、右の余白に書いた計算など）があるページは、それも入るまで紙を広げる（fitPages）
 *
 * 迷うものは中身に入れる（字や図が欠けないように）。除いたものも、図の拡大（src/lib/zoom.ts）では元の画像のとおり全部見える。
 */

/** 白黒の画像（1 が黒） */
export type Bits = { d: Uint8Array; w: number; h: number };
/** 範囲（画素。傾きを戻した画像の左上から） */
export type Box = { x0: number; x1: number; y0: number; y1: number };
/**
 * ページ画像の大きさ・傾きを戻す角度（度。右回りが正）・中身の範囲・字の大きさ（画素。字の少ないページは null）。
 * tight は、離れた縦の線があるページで、それを入れないときの範囲（contentOf）
 */
export type PageSize = { w: number; h: number; rot: number; box: Box; tight?: Box; em: number | null };
/** 紙（白い枠）の幅を 1 としたときの、画像の幅 k・回す前の左端 x と上端 y・紙の高さ h、傾きを戻す角度 rot（画像の真ん中が中心）、画像の縦横比 r（高さ÷幅） */
export type PageFit = { k: number; x: number; y: number; h: number; rot: number; r: number };
/** ページの上の書き込みの点 [x, y, x, y, …]（画像の幅を 1 とした、画像の左上からの位置） */
export type PageInk = number[];

/** これより暗い画素を、字や図とみなす（ページ画像を作ったときの値と同じ）。紙が灰色に写ったスキャンでは、紙の色より PAPER だけ暗い所まで下げ、字の色の平均が FAINT より明るいうすいスキャンでは、そこまで上げる */
const DARK = 170;
const PAPER = 45;
const FAINT = 140;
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
  const hist = new Uint32Array(256);
  for (let i = 0, j = 0; i < d.length; i++, j += 4) {
    d[i] = Math.round(0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]);
    hist[d[i]]++;
  }
  let paper = 255;
  for (let v = 254; v >= 128; v--) if (hist[v] > hist[paper]) paper = v;
  let dark = Math.min(DARK, paper - PAPER);
  let n = 0;
  let sum = 0;
  for (let v = 0; v < dark; v++) {
    n += hist[v];
    sum += hist[v] * v;
  }
  if (sum > n * FAINT) dark = paper - PAPER;
  for (let i = 0; i < d.length; i++) d[i] = d[i] < dark ? 1 : 0;
  return { d, w, h };
}

/**
 * 字の行の傾き deg（度。右下がりが正）と、行がどれだけはっきり分かれたか sure（1 がまったく分かれないとき）。字の上の端の点を、いろいろな向きに行へまとめ、いちばん行がはっきり分かれる向きを選ぶ。
 * 行がはっきりしないページ（図だけのページなど）や、傾きがごくわずかなページは 0
 */
export function skewOf({ d, w, h }: Bits): { deg: number; sure: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 1; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[y * w + x] && !d[(y - 1) * w + x]) {
        xs.push(x - w / 2);
        ys.push(y);
      }
  if (xs.length < 300) return { deg: 0, sure: 1 };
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
  const sure = Math.round((fine[1] / mid) * 100) / 100;
  if (Math.abs(rough[0]) > MAX_SKEW - 0.3 || sure < 1.3 || Math.abs(fine[0]) < 0.15 || fine[1] < score(0) * 1.03) return { deg: 0, sure };
  return { deg: Math.round(fine[0] * 100) / 100, sure };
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
export function blobsOf({ d, w, h }: Bits): Box[] {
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
 * 中身（字と図）の範囲。字や図とはっきりわかる大きさのものを全部含む範囲をとり、近くにある細いもの・小さいものを足す。離れてある小さな点（汚れ）は入れない。
 * 離れてある細い縦の線は、スキャンに写った紙の端のことも、図の一部（矢印など）のこともある。入れたときの範囲を box に、入れないときの範囲を tight に出し、
 * どちらにするかは、ほかのページの字の幅と比べて決める（fitPages）。何もなければ null
 */
export function contentOf({ w }: Pick<Bits, 'w'>, all: Box[]): { box: Box; tight?: Box } | null {
  const isBar = (p: Box) => p.y1 - p.y0 > Math.max(SMALL * 3, (p.x1 - p.x0) * 4) && p.x1 - p.x0 < w * 0.05;
  const bars = all.filter(isBar);
  // 縦の線と同じ縦の並びにある、同じくらいの太さの短いものは、その線の切れはし
  const isBit = (p: Box) => p.x1 - p.x0 <= SMALL * 2 && bars.some((q) => Math.abs(p.x0 - q.x0) <= SMALL && Math.abs(p.x1 - q.x1) <= SMALL);
  const isBig = (p: Box) => ((p.x1 - p.x0 > SMALL && p.y1 - p.y0 > SMALL) || p.x1 - p.x0 > SMALL * 3) && !isBar(p) && !isBit(p);
  const thin = all.filter((p) => !isBig(p) && (p.x1 - p.x0 > 2 || p.y1 - p.y0 > 2));
  const tall = thin.filter((p) => p.y1 - p.y0 > SMALL);
  const big = all.filter(isBig);
  if (!big.length) big.push(...tall);
  if (!big.length) return null;
  const far = w * FAR;
  // 点線のように、細いものが中身から続いていれば、その先まで足す
  const spread = (from: Box[]) => {
    const r = around(from);
    for (let rest = thin; ; ) {
      const near = (p: Box) => p.x1 > r.x0 - far && p.x0 < r.x1 + far && p.y1 > r.y0 - far && p.y0 < r.y1 + far;
      const got = rest.filter(near);
      if (!got.length) return r;
      rest = rest.filter((p) => !near(p));
      Object.assign(r, around([r, ...got]));
    }
  };
  const tight = spread(big);
  const box = spread([...big, ...tall]);
  return box.x0 < tight.x0 || box.x1 > tight.x1 ? { box, tight } : { box };
}

/** 全部を含む範囲 */
const around = (list: Box[]): Box => {
  const r = { ...list[0] };
  for (const p of list) {
    r.x0 = Math.min(r.x0, p.x0);
    r.x1 = Math.max(r.x1, p.x1);
    r.y0 = Math.min(r.y0, p.y0);
    r.y1 = Math.max(r.y1, p.y1);
  }
  return r;
};

/** 字の大きさ（画素）。漢字くらいの形のかたまりの、大きいほうから3割のところの大きさ。同じ解像度のページどうしでは 1 割も違わない。字が少なければ null */
export function emOf(all: Box[]): number | null {
  const s: number[] = [];
  for (const p of all) {
    const a = p.x1 - p.x0;
    const b = p.y1 - p.y0;
    if (Math.min(a, b) >= 10 && Math.max(a, b) <= 70 && Math.max(a, b) < Math.min(a, b) * 1.8) s.push(Math.max(a, b));
  }
  return s.length < 40 ? null : s.sort((x, y) => x - y)[Math.floor(s.length * 0.7)];
}

/** 測れないページ：画像の全体を中身とみなす（まわりの余白は足さない） */
const whole = (w: number, h: number): PageSize => ({ w, h, rot: 0, em: null, box: { x0: PAD, x1: w - PAD, y0: PAD, y1: h - PAD } });

/** 画素から、傾きと中身の範囲を測る */
export function readPage(rgba: ArrayLike<number>, w: number, h: number): PageSize {
  return checkPage(rgba, w, h).size;
}

/**
 * 点検（src/kakoset/PageCheck.tsx）で見るもの：sure は行のはっきりさ、cut は中身（tight があれば tight）に入れなかったものの大きさ（大きい順。[幅, 高さ]）、
 * gap は中身の左・右の端の近くに残ったすき間（中身の幅に対する割合）
 */
export type PageNote = { sure: number; cut: [number, number][]; gap: [number, number] };

/** readPage と同じことをして、点検のための数も返す */
export function checkPage(rgba: ArrayLike<number>, w: number, h: number): { size: PageSize; note: PageNote } {
  const bits = toBits(rgba, w, h);
  const { deg, sure } = skewOf(bits);
  const rot = -deg || 0;
  const t = turn(bits, rot);
  const all = blobsOf(t);
  const c = contentOf(t, all);
  if (!c) return { size: whole(w, h), note: { sure, cut: [], gap: [0, 0] } };
  const b = c.tight ?? c.box;
  const out = (p: Box) => ({ x0: p.x0 - t.pad, x1: p.x1 - t.pad, y0: p.y0 - t.pad, y1: p.y1 - t.pad });
  const size: PageSize = { w, h, rot, em: emOf(all), box: out(c.box), ...(c.tight && { tight: out(c.tight) }) };
  const cut = all
    .filter((p) => p.x1 <= b.x0 || p.x0 >= b.x1 || p.y1 <= b.y0 || p.y0 >= b.y1)
    .map((p): [number, number] => [p.x1 - p.x0, p.y1 - p.y0])
    .sort((x, y) => y[0] * y[1] - x[0] * x[1]);
  return { size, note: { sure, cut, gap: gapsOf(all, b) } };
}

/** 中身の左・右の 3 割の中にある、何もない縦の帯のいちばん広い幅（中身の幅に対する割合）。端に離れたものがぽつんとあると大きくなる */
function gapsOf(all: Box[], b: Box): [number, number] {
  const n = b.x1 - b.x0;
  const on = new Uint8Array(n + 1);
  for (const p of all) if (p.y1 > b.y0 && p.y0 < b.y1) on.fill(1, Math.max(0, p.x0 - b.x0), Math.max(0, Math.min(n, p.x1 - b.x0)));
  const best = (from: number, to: number) => {
    let max = 0;
    let run = 0;
    for (let x = from; x < to; x++) {
      run = on[x] ? 0 : run + 1;
      max = Math.max(max, run);
    }
    return Math.round((max / n) * 100) / 100;
  };
  return [best(0, Math.floor(n * 0.3)), best(Math.floor(n * 0.7), n)];
}

/** 字を、欄の幅のこの割合より大きくは出さない（1行 28 字くらい。中身の幅が狭い問題でも、字を引き伸ばしすぎないように） */
const MAX_EM = 0.036;
/** 字の大きさの違いがこれより小さければ、同じ解像度の画像とみなす */
const SAME_EM = 0.15;

const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : 0);

/**
 * それぞれのページの解像度（ほかのページを 1 としたときの割合）。ほとんどの問題では、どのページも同じ解像度なので 1。
 * 字の大きさが違うページは、字の大きさでそろえたほうが中身の幅もほかのページに近くなるときだけ、解像度が違うとみなす
 */
function unitsOf(ems: (number | null)[], widths: number[]): number[] {
  const m = median(ems.filter((e) => e !== null));
  const same = (e: number | null) => !!e && Math.abs(e / m - 1) <= SAME_EM;
  const usual = median(widths.filter((_, i) => same(ems[i])));
  const off = (w: number) => Math.abs(Math.log(w / usual));
  return ems.map((e, i) => (e && !same(e) && off(widths[i] / (e / m)) < off(widths[i]) / 2 ? e / m : 1));
}

/** 図は、字のあるページの字の幅の、この倍より外へは出ないとみなす */
const COLUMN = 1.08;

/** ページごとの中身の範囲。離れた縦の線は、入れると字の幅からはみ出すなら、図の一部ではなく紙の端の線とみなして入れない（字のあるページがなければ入れる） */
export function pickBoxes(pages: (PageSize | null)[]): (Box | null)[] {
  const width = (b: Box) => b.x1 - b.x0;
  const text = Math.max(0, ...pages.map((p) => (p?.em ? width(p.tight ?? p.box) : 0)));
  return pages.map((p) => p && (p.tight && text && width(p.box) > text * COLUMN ? p.tight : p.box));
}

/** 1つの問題のページの出し方（読めなかったページは null）。いちばん幅の広いページを紙の幅いっぱいにして、ほかのページも同じ倍率で出す */
export function fitPages(pages: (PageSize | null)[], ink: (PageInk | undefined)[] = []): (PageFit | null)[] {
  const box = pickBoxes(pages).map((b) => b && { x0: b.x0 - PAD, x1: b.x1 + PAD, y0: b.y0 - PAD, y1: b.y1 + PAD });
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
  const units = unitsOf(
    pages.map((p) => p && p.em),
    box.map(width),
  );
  const em = median(pages.flatMap((p, i) => (p?.em ? [p.em / units[i]] : [])));
  /** それぞれのページで、紙の幅にあたる画素数 */
  const bases = () => {
    const max = Math.max(em / MAX_EM, ...box.map((b, i) => width(b) / units[i]));
    return units.map((u) => max * u);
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

/** 画像（blob: の URL）を読み込む */
export async function loadImg(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  await new Promise((ok, ng) => {
    img.onload = ok;
    img.onerror = ng;
    img.src = src;
  });
  return img;
}

/** 画像の画素（白い紙に置いた色） */
export function pixelsOf(img: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

/** 画像の傾きと中身を測る。画素を読めない端末では、画像をそのまま中身とみなす */
export async function measurePage(src: string): Promise<PageSize> {
  const img = await loadImg(src);
  try {
    return readPage(pixelsOf(img), img.naturalWidth, img.naturalHeight);
  } catch {
    return whole(img.naturalWidth, img.naturalHeight);
  }
}
