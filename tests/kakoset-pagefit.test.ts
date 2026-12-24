import { describe, expect, it } from 'vitest';
import { blobsOf, checkPage, contentOf, emOf, fitPages, pickBoxes, readPage, skewOf, toBits, turn, type Bits, type PageSize } from '../src/kakoset/pageFit';
import { oddPages, takeTurns } from '../src/kakoset/oddPages';

type Rect = [x: number, y: number, w: number, h: number];

/** 白い紙に、黒い四角 [x, y, 幅, 高さ] を並べた画像 */
function paper(w: number, h: number, rects: Rect[]) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y, rw, rh] of rects)
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) d.fill(0, (j * w + i) * 4, (j * w + i) * 4 + 3);
  return d;
}
const inner = (b: Bits) => contentOf(b, blobsOf(b));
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
    expect(skewOf(page).deg).toBe(0);
    expect(skewOf(page).sure).toBeGreaterThan(1.3);
  });
  it.each([-2.1, -0.8, 0.5, 1.4])('%s 度傾いたページの傾きがわかり、戻すとまっすぐになる', (deg) => {
    const t = turn(page, deg);
    expect(Math.abs(skewOf(t).deg - deg)).toBeLessThan(0.12);
    expect(skewOf(turn(t, -skewOf(t).deg)).deg).toBe(0);
  });
  it('行のないページ（図だけ・何もない）は回さない', () => {
    expect(skewOf(bits(300, 300, [[50, 50, 200, 200]])).deg).toBe(0);
    expect(skewOf(bits(300, 300, [])).deg).toBe(0);
  });
});

describe('ページの中身の範囲', () => {
  const box = { x0: 60, x1: 535, y0: 40, y1: 432 };
  /** 1ページだけの問題として、中身とみなした範囲 */
  const picked = (rects: Rect[], w = 700) => pickBoxes([readPage(paper(w, 480, rects), w, 480)])[0];
  it('字の端まで。右に離れてある紙の端の線（とぎれとぎれ）と汚れは入れない', () => {
    expect(inner(bits(700, 480, TEXT))).toEqual({ box });
    const edge: Rect[] = [
      [620, 10, 2, 90],
      [621, 104, 2, 40],
      [620, 160, 3, 5],
      [618, 200, 9, 15],
      [621, 300, 2, 150],
      [670, 80, 4, 4],
      [690, 200, 2, 3],
      [5, 300, 3, 3],
    ];
    expect(picked([...TEXT, ...edge])).toEqual(box);
    // 太い影の帯も
    expect(picked([...TEXT, [640, 5, 14, 470]])).toEqual(box);
  });
  it('字や横線は、離れていても入れる。近くの句読点や、中身から続く点線も入れる', () => {
    expect(inner(bits(700, 480, [...TEXT, [660, 200, 12, 14]]))?.box.x1).toBe(672);
    expect(inner(bits(700, 480, [...TEXT, [620, 200, 60, 1]]))?.box.x1).toBe(680);
    expect(inner(bits(700, 480, [...TEXT, [545, 200, 4, 4]]))?.box.x1).toBe(549);
    const dots: Rect[] = [0, 1, 2, 3, 4, 5].map((i) => [545 + i * 20, 200, 6, 2]);
    expect(inner(bits(700, 480, [...TEXT, ...dots]))?.box.x1).toBe(651);
  });
  it('離れた縦の線は、入れたときと入れないときの範囲を出す。字のあるページがなければ、図の一部として入れる', () => {
    expect(inner(bits(700, 480, [[100, 100, 150, 150], [500, 80, 2, 200]]))).toEqual({
      box: { x0: 100, x1: 502, y0: 80, y1: 280 },
      tight: { x0: 100, x1: 250, y0: 100, y1: 250 },
    });
    expect(picked([[100, 100, 150, 150], [500, 80, 2, 200]])?.x1).toBe(502);
  });
  it('紙が灰色に写ったスキャンでも同じ', () => {
    const d = paper(700, 480, TEXT);
    for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = d[i] ? 150 + ((i * 7) % 11) : 40;
    expect(readPage(d, 700, 480).box).toEqual(box);
  });
  it('汚れしかなければ null。測るときは画像の全体を中身とみなす', () => {
    expect(inner(bits(50, 50, [[10, 10, 2, 2]]))).toBeNull();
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

describe('字の大きさ', () => {
  it('漢字くらいの形のかたまりから測る。字が少なければ null', () => {
    expect(emOf(blobsOf(bits(600, 480, TEXT)))).toBe(16);
    expect(emOf(blobsOf(bits(600, 480, TEXT.slice(0, 30))))).toBeNull();
  });
});

/** 中身の端から余白 12 を引いた、幅 w・高さ h いっぱいに中身のある画像 */
const full = (w: number, h: number, more: Partial<PageSize> = {}): PageSize => ({ w, h, rot: 0, em: 18, box: { x0: 12, x1: w - 12, y0: 12, y1: h - 12 }, ...more });

describe('ページの置き方', () => {
  it('中身のいちばん広いページが紙の幅いっぱい、図だけのページは同じ倍率で真ん中', () => {
    const [text, fig] = fitPages([full(700, 1000), full(280, 400, { em: null })]);
    expect(text).toMatchObject({ k: 1, x: 0 });
    expect(text?.h).toBeCloseTo(1000 / 700);
    expect(fig?.k).toBeCloseTo(0.4);
    expect(fig?.x).toBeCloseTo(0.3);
    expect(fig?.h).toBeCloseTo(400 / 700);
  });
  it('右に余白の残ったページも、字の大きさと左右の余白がほかのページとそろう', () => {
    const [a, b] = fitPages([full(700, 1000), full(875, 1000, { box: { x0: 12, x1: 688, y0: 12, y1: 988 } })]);
    expect(a?.k).toBe(1);
    expect(b?.k).toBeCloseTo(1.25);
    expect(b?.x).toBeCloseTo(0);
  });
  it('解像度の違うページは、字の大きさでそろえる', () => {
    const [a, b, c] = fitPages([full(700, 1000), full(1400, 2000, { em: 36 }), full(350, 400, { em: 18 })]);
    expect(a?.k).toBe(1);
    expect(b?.k).toBe(1);
    expect(c?.k).toBe(0.5);
  });
  it('字の小さいページでも、中身の幅がほかのページとそろっていれば、同じ解像度とみなす', () => {
    for (const f of fitPages([full(700, 1000), full(700, 1000, { em: 13 }), full(690, 1000)])) expect(f?.k).toBeGreaterThan(0.98);
  });
  it('中身の幅の狭い問題でも、字は引き伸ばしすぎない', () => {
    const [f] = fitPages([full(300, 400)]);
    expect(f?.k).toBeCloseTo(300 / 500);
    expect(f?.x).toBeCloseTo(0.2);
  });
  it('図だけのページの離れた縦の線は、ほかのページの字の幅からはみ出すなら、紙の端の線とみなす', () => {
    const fig = (x1: number) => full(900, 400, { em: null, box: { x0: 100, x1, y0: 12, y1: 388 }, tight: { x0: 100, x1: 300, y0: 50, y1: 200 } });
    const [a, b] = fitPages([full(700, 1000), fig(850)]);
    expect(a?.k).toBe(1);
    expect(b?.h).toBeCloseTo((150 + 24) / 700);
    // 字の幅の中なら、図の一部（矢印など）
    expect(fitPages([full(700, 1000), fig(700)])[1]?.h).toBeCloseTo(400 / 700);
  });
  it('読めなかったページは null、ほかのページだけで決める', () => {
    expect(fitPages([null, full(700, 100)])).toMatchObject([null, { k: 1, x: 0 }]);
    expect(fitPages([null])).toEqual([null]);
  });
  it('紙の外に出てしまう書き込みがあれば、それも入るまで紙を広げる', () => {
    const wide = full(1000, 1000, { box: { x0: 12, x1: 688, y0: 12, y1: 988 } });
    const pages = [wide, full(700, 1000)];
    const base = fitPages(pages);
    // 字の上の書き込みでは変わらない
    expect(fitPages(pages, [[0.2, 0.5], []])).toEqual(base);
    const [a, b] = fitPages(pages, [[0.2, 0.5, 0.9, 0.5], []]);
    const right = (a?.x ?? 0) + (a?.k ?? 0) * 0.9;
    expect(right).toBeLessThan(1);
    expect(right).toBeGreaterThan(0.95);
    // ほかのページの字の大きさも同じ
    expect((a?.k ?? 0) / 1000).toBeCloseTo((b?.k ?? 0) / 700);
    // 中身は左にはみ出さない
    expect((a?.x ?? 0) + (a?.k ?? 0) * 0.012).toBeGreaterThanOrEqual(0);
  });
});

describe('問題用紙の点検', () => {
  const check = (rects: Rect[], w = 700, h = 480) => checkPage(paper(w, h, rects), w, h);
  it('ふつうのページは何も言わない。除いた端の線は大きい順に出す', () => {
    const p = check([...TEXT, [620, 10, 2, 90], [670, 80, 4, 4]]);
    expect(p.note).toMatchObject({ cut: [[2, 90], [4, 4]] });
    expect(oddPages([p])).toEqual([[]]);
  });
  it('読めないページ・端にぽつんと残ったもの・太い帯・字の大きさの違いを見つける', () => {
    const lone = check([...TEXT, [670, 200, 14, 14]]);
    const bar = check([...TEXT, [640, 5, 14, 470]]);
    expect(oddPages([null, lone])).toEqual([['err'], ['gap']]);
    expect(oddPages([bar])).toEqual([['cut']]);
    // 字の幅の中なら残す
    expect(oddPages([lone, bar])[1]).toEqual(['line']);
    const p = check(TEXT);
    const other = { ...p, size: { ...p.size, em: 30 } };
    expect(oddPages([p, p, other])).toEqual([[], [], ['em']]);
  });
  it('保存する縮小画像は、組ごとに順番に、全部を1回ずつ選ぶ', () => {
    const list = [...Array.from({ length: 20 }, (_, i) => 'a' + i), 'b0', 'b1', 'c0'];
    const got = takeTurns(list, (x) => x[0]);
    expect(got.slice(0, 5)).toEqual(['a0', 'b0', 'c0', 'a8', 'b1']);
    expect([...got].sort()).toEqual([...list].sort());
  });
});
