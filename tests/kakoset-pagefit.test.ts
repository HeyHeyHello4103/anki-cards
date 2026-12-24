import { describe, expect, it } from 'vitest';
import { contentX, fitPages } from '../src/kakoset/pageFit';

/** 白い紙に、黒い四角 [x, y, 幅, 高さ] を並べた画像 */
function paper(w: number, h: number, rects: [number, number, number, number][]) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y, rw, rh] of rects)
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) d.fill(0, (j * w + i) * 4, (j * w + i) * 4 + 3);
  return d;
}

describe('ページ画像の中身の左右', () => {
  it('字や図の端に余白 12 を足す（画像の外には出ない）', () => {
    expect(contentX(paper(400, 100, [[100, 10, 150, 20]]), 400, 100)).toEqual({ x0: 88, x1: 262 });
    expect(contentX(paper(400, 100, [[5, 10, 390, 20]]), 400, 100)).toEqual({ x0: 0, x1: 400 });
  });
  it('端に離れてある小さな汚れは数えない', () => {
    const text: [number, number, number, number] = [100, 10, 150, 20];
    expect(contentX(paper(400, 100, [text, [390, 12, 3, 2], [380, 60, 2, 3], [330, 80, 1, 1], [2, 40, 2, 2]]), 400, 100)).toEqual({ x0: 88, x1: 262 });
  });
  it('字くらいの大きさのもの・線・中身に近い点は残す', () => {
    const text: [number, number, number, number] = [100, 10, 150, 20];
    expect(contentX(paper(400, 100, [text, [380, 12, 6, 9]]), 400, 100).x1).toBe(398);
    expect(contentX(paper(400, 100, [text, [360, 50, 30, 1]]), 400, 100).x1).toBe(400);
    expect(contentX(paper(400, 100, [text, [258, 28, 2, 2]]), 400, 100).x1).toBe(272);
  });
  it('何もない・汚れだけのページは、画像の幅のまま', () => {
    expect(contentX(paper(50, 50, []), 50, 50)).toEqual({ x0: 0, x1: 50 });
    expect(contentX(paper(50, 50, [[10, 10, 2, 2]]), 50, 50)).toEqual({ x0: 0, x1: 50 });
  });
});

describe('ページの縮尺をそろえる', () => {
  it('中身のいちばん広いページが紙の幅いっぱい、図だけのページは同じ倍率で真ん中', () => {
    const [text, fig] = fitPages([
      { w: 700, h: 1000, x0: 0, x1: 700 },
      { w: 280, h: 400, x0: 0, x1: 280 },
    ]);
    expect(text).toEqual({ k: 1, m: 0 });
    expect(fig?.k).toBeCloseTo(0.4);
    expect(fig?.m).toBeCloseTo(0.3);
  });
  it('汚れで広く残ったページも、字の大きさがほかのページとそろう', () => {
    const [a, b] = fitPages([
      { w: 700, h: 1000, x0: 0, x1: 700 },
      { w: 875, h: 1000, x0: 0, x1: 700 },
    ]);
    expect(a?.k).toBe(1);
    expect(b).toEqual({ k: 1.25, m: 0 });
  });
  it('読めなかったページは null、ほかのページだけで決める', () => {
    expect(fitPages([null, { w: 300, h: 100, x0: 0, x1: 300 }])).toEqual([null, { k: 1, m: 0 }]);
    expect(fitPages([null])).toEqual([null]);
  });
});
