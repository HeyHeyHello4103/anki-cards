import { describe, expect, it } from 'vitest';
import { contentOf, fitPages, readPage, skewOf, toBits, turn, type PageSize } from '../src/kakoset/pageFit';

type Rect = [x: number, y: number, w: number, h: number];

/** 白い紙に、黒い四角 [x, y, 幅, 高さ] を並べた画像 */
function paper(w: number, h: number, rects: Rect[]) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y, rw, rh] of rects)
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) d.fill(0, (j * w + i) * 4, (j * w + i) * 4 + 3);
  return d;
}
const bits = (w: number, h: number, rects: Rect[]) => toBits(paper(w, h, rects), w, h);

/** 字の行のかわり：高さのまちまちな四角を、行の下端をそろえて並べたもの */
function lines(x: number, y: number, n: number, chars = 24): Rect[] {
  const out: Rect[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < chars; c++) out.push([x + c * 20, y + r * 34 + ((c * 7 + r * 3) % 3), 15, 16 - ((c * 5 + r) % 3)]);
  return out;
}
const TEXT = lines(60, 40, 12); // x は 60〜535、y は 40〜432

describe('スキャンの傾き', () => {
  const page = bits(600, 480, TEXT);
  it('まっすぐなページは 0', () => {
    expect(skewOf(page)).toBe(0);
  });
  it.each([-2.1, -0.8, 0.5, 1.4])('%s 度傾いたページの傾きがわかり、戻すとまっすぐになる', (deg) => {
    const t = turn(page, deg);
    expect(Math.abs(skewOf(t) - deg)).toBeLessThan(0.12);
    expect(skewOf(turn(t, -skewOf(t)))).toBe(0);
  });
  it('行のないページ（図だけ・何もない）は回さない', () => {
    expect(skewOf(bits(300, 300, [[50, 50, 200, 200]]))).toBe(0);
    expect(skewOf(bits(300, 300, []))).toBe(0);
  });
});

describe('ページの中身の範囲', () => {
  const box = { x0: 60, x1: 535, y0: 40, y1: 432 };
  it('字の端まで。右に離れてある紙の端の線（とぎれとぎれ）と汚れは入れない', () => {
    expect(contentOf(bits(700, 480, TEXT))).toEqual(box);
    const edge: Rect[] = [
      [620, 10, 2, 90],
      [621, 104, 2, 40],
      [620, 160, 3, 5],
      [621, 300, 2, 150],
      [670, 80, 4, 4],
      [690, 200, 2, 3],
      [5, 300, 3, 3],
    ];
    expect(contentOf(bits(700, 480, [...TEXT, ...edge]))).toEqual(box);
  });
  it('字や横線は、離れていても入れる。近くの句読点や、中身から続く点線も入れる', () => {
    expect(contentOf(bits(700, 480, [...TEXT, [660, 200, 12, 14]]))?.x1).toBe(672);
    expect(contentOf(bits(700, 480, [...TEXT, [620, 200, 60, 1]]))?.x1).toBe(680);
    expect(contentOf(bits(700, 480, [...TEXT, [545, 200, 4, 4]]))?.x1).toBe(549);
    const dots: Rect[] = [0, 1, 2, 3, 4, 5].map((i) => [545 + i * 20, 200, 6, 2]);
    expect(contentOf(bits(700, 480, [...TEXT, ...dots]))?.x1).toBe(651);
  });
  it('中身の狭いページ（図だけ）では、離れた縦の線も図の一部として入れる', () => {
    expect(contentOf(bits(700, 480, [[100, 100, 150, 150], [500, 80, 2, 200]]))).toEqual({ x0: 100, x1: 502, y0: 80, y1: 280 });
  });
  it('汚れしかなければ null。測るときは画像の全体を中身とみなす', () => {
    expect(contentOf(bits(50, 50, [[10, 10, 2, 2]]))).toBeNull();
    const [f] = fitPages([readPage(paper(50, 60, []), 50, 60)]);
    expect(f).toMatchObject({ k: 1, x: 0, rot: 0 });
    expect(f?.y).toBeCloseTo(0);
    expect(f?.h).toBeCloseTo(1.2);
  });
  it('傾いたページは、傾きを戻したときの範囲になる', () => {
    const t = turn(bits(600, 480, TEXT), -1);
    const rgba = new Uint8ClampedArray(t.w * t.h * 4).fill(255);
    t.d.forEach((v, i) => v && rgba.fill(0, i * 4, i * 4 + 3));
    const p = readPage(rgba, t.w, t.h);
    expect(p.rot).toBeGreaterThan(0.88);
    expect(p.rot).toBeLessThan(1.12);
    for (const k of ['x0', 'x1', 'y0', 'y1'] as const) expect(Math.abs(p.box[k] - t.pad - box[k])).toBeLessThan(4);
  });
});

/** 中身の端から余白 12 を引いた、幅 w・高さ h いっぱいに中身のある画像 */
const full = (w: number, h: number, more: Partial<PageSize> = {}): PageSize => ({ w, h, rot: 0, box: { x0: 12, x1: w - 12, y0: 12, y1: h - 12 }, ...more });

describe('ページの置き方', () => {
  it('中身のいちばん広いページが紙の幅いっぱい、図だけのページは同じ倍率で真ん中', () => {
    const [text, fig] = fitPages([full(700, 1000), full(280, 400)]);
    expect(text).toMatchObject({ k: 1, x: 0 });
    expect(text?.h).toBeCloseTo(1000 / 700);
    expect(fig?.k).toBeCloseTo(0.4);
    expect(fig?.x).toBeCloseTo(0.3);
    expect(fig?.h).toBeCloseTo(400 / 700);
  });
  it('右に余白の残ったページも、字の大きさと左右の余白がほかのページとそろう', () => {
    const wide = full(875, 1000, { box: { x0: 12, x1: 688, y0: 12, y1: 988 } });
    for (const same of [true, false]) {
      const [a, b] = fitPages([full(700, 1000), wide], same);
      expect(a?.k).toBe(1);
      expect(b?.k).toBeCloseTo(1.25);
      expect(b?.x).toBeCloseTo(0);
    }
  });
  it('解像度のわからない冊子は、ページごとに決める。中身が狭いページは引き伸ばさない', () => {
    const [a, b, c] = fitPages([full(700, 1000), full(1400, 2000), full(700, 1000, { box: { x0: 100, x1: 300, y0: 12, y1: 400 } })], false);
    expect(a?.k).toBe(1);
    expect(b?.k).toBe(1);
    expect(c?.k).toBe(1);
    expect(c?.x).toBeCloseTo(0.5 - 200 / 700); // 中身を真ん中に
  });
  it('読めなかったページは null、ほかのページだけで決める', () => {
    expect(fitPages([null, full(300, 100)])).toMatchObject([null, { k: 1, x: 0 }]);
    expect(fitPages([null])).toEqual([null]);
  });
  it('紙の外に出てしまう書き込みがあれば、それも入るまで紙を広げる', () => {
    const wide = full(1000, 1000, { box: { x0: 12, x1: 688, y0: 12, y1: 988 } });
    const pages = [wide, full(700, 1000)];
    const base = fitPages(pages);
    // 字の上の書き込みでは変わらない
    expect(fitPages(pages, true, [[0.2, 0.5], []])).toEqual(base);
    const [a, b] = fitPages(pages, true, [[0.2, 0.5, 0.9, 0.5], []]);
    const right = (a?.x ?? 0) + (a?.k ?? 0) * 0.9;
    expect(right).toBeLessThan(1);
    expect(right).toBeGreaterThan(0.95);
    // ほかのページの字の大きさも同じ
    expect((a?.k ?? 0) / 1000).toBeCloseTo((b?.k ?? 0) / 700);
    // 中身は左にはみ出さない
    expect((a?.x ?? 0) + (a?.k ?? 0) * 0.012).toBeGreaterThanOrEqual(0);
  });
});
