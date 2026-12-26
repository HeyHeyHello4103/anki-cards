import { describe, expect, it } from 'vitest';
import { anchorStroke, canDraw, cleanArch, cleanStrokes, fingerScrolls, fitOf, offsetOf, PEN_STALE_MS, penStillDown, pickAnchor, placed, touches } from '../src/kakoset/ink';
import { figItems } from '../src/kakoset/FigWin';
import { inkId } from '../src/kakoset/inkStore';

describe('書き込み：段落に結びつける', () => {
  const tops = [0, 100, 400, 900];
  it('書き始めた所のすぐ上の段落', () => {
    expect(pickAnchor(tops, 50)).toBe(0);
    expect(pickAnchor(tops, 100)).toBe(1);
    expect(pickAnchor(tops, 899)).toBe(2);
    expect(pickAnchor(tops, 5000)).toBe(3);
    expect(pickAnchor([20], 10)).toBe(-1);
    expect(pickAnchor([], 10)).toBe(-1);
  });
  it('段落の上端からの位置で覚え、段落が動けば線もいっしょに動く', () => {
    const s = anchorStroke('r', 6, [10, 450, 30, 470], tops);
    expect(s).toEqual({ c: 'r', w: 6, a: 2, t: 400, p: [10, 50, 30, 70] });
    expect(offsetOf(s, tops)).toBe(400);
    // 上の図が読み込まれて、段落が 300 下がった
    const moved = [0, 100, 700, 1200];
    expect(offsetOf(s, moved)).toBe(700);
    // 段落が見つからないときは、書いたときの位置
    expect(offsetOf(s, [0, 100])).toBe(400);
  });
  it('消しゴムは今の位置で当たりを見る', () => {
    const s = anchorStroke('k', 6, [10, 450, 30, 470], tops);
    expect(touches(s, tops, [12, 452])).toBe(true);
    expect(touches(s, tops, [12, 752])).toBe(false);
    expect(touches(s, [0, 100, 700], [12, 752])).toBe(true);
  });
});

describe('書き込み：ペン・指・マウスで書けるか', () => {
  it('「読む」は、ペンでも指でもマウスでも書かない（2026-12-26 本人の希望）', () => {
    for (const pen of [false, true]) for (const finger of [false, true]) {
      expect(fingerScrolls('read', pen, finger)).toBe(false);
      for (const k of ['pen', 'touch', 'mouse']) expect(canDraw(k, 'read', pen, finger)).toBe(false);
    }
  });
  it('「書く」は、ペンを使ったことのない端末では指でも書ける', () => {
    expect(fingerScrolls('write', false, false)).toBe(false);
    for (const k of ['pen', 'touch', 'mouse']) expect(canDraw(k, 'write', false, false)).toBe(true);
  });
  it('ペンを使った端末の「書く」は、指はスクロール（ペンとマウスは書ける）', () => {
    expect(fingerScrolls('write', true, false)).toBe(true);
    expect(canDraw('touch', 'write', true, false)).toBe(false);
    expect(canDraw('pen', 'write', true, false)).toBe(true);
    expect(canDraw('mouse', 'write', true, false)).toBe(true);
  });
  it('「指でも書く」を押すと指でも書ける', () => {
    expect(fingerScrolls('write', true, true)).toBe(false);
    expect(canDraw('touch', 'write', true, true)).toBe(true);
  });
});

describe('ペンを離したのを取りこぼしたとき（2026-12-26「読むなのにスクロール出来なくなった」）', () => {
  const ipad = (...kinds: string[]) => kinds.map((touchType) => ({ touchType }));
  it('iPad（touchType がわかる）：触れている点にペンがあれば書いている途中、指だけなら離している', () => {
    expect(penStillDown(ipad('stylus', 'direct'), 0, 1e9)).toBe(true);
    expect(penStillDown(ipad('direct'), Date.now(), Date.now())).toBe(false);
    expect(penStillDown(ipad('direct', 'direct'), Date.now(), Date.now())).toBe(false);
  });
  it('touchType のないブラウザ：ペンの最後の動きから少しのあいだだけ書いている途中とみなす', () => {
    expect(penStillDown([{}], 1000, 1000 + PEN_STALE_MS - 1)).toBe(true);
    expect(penStillDown([{}], 1000, 1000 + PEN_STALE_MS)).toBe(false);
  });
});

describe('書き込み：保存した形を読む', () => {
  it('形の合わない線は捨てる', () => {
    const v = [
      { c: 'k', w: 6, a: 1, t: 100, p: [1, 2, 3, 4] },
      { c: 'x', p: [1, 2] },
      { c: 'r', p: [1, 2, 3] },
      { c: 'b', p: [1, 'a'] },
      null,
      { c: 'y', p: [5, 6] },
    ];
    expect(cleanStrokes(v)).toEqual([
      { c: 'k', w: 6, a: 1, t: 100, p: [1, 2, 3, 4] },
      { c: 'y', w: 44, a: -1, t: 0, p: [5, 6] },
    ]);
    expect(cleanStrokes(undefined)).toEqual([]);
  });
  it('前の回のしるしは正の整数だけ、重ねずに並べる', () => {
    expect(cleanArch([2, 1, 2, 0, -1, 1.5, 'a'])).toEqual([1, 2]);
    expect(cleanArch(null)).toEqual([]);
  });
  it('ドキュメントの id に / を入れない', () => {
    expect(inkId('abc', 'todaiphys-2020-1')).toBe('abc~todaiphys-2020-1');
    expect(inkId('a/b', 'c/d')).toBe('a_b~c_d');
  });
});

describe('図の小窓', () => {
  it('問題タブの図を、画面に出る順に1枚ずつ', () => {
    const items = figItems([
      {
        label: '問題',
        cls: '',
        blocks: [
          { html: '<p>a</p>' },
          { fig: { svg: 'data:svg1', images: ['data/img/a.png'], alt: '図' } },
          { html: '<p>b</p>' },
          { fig: { svg: null, images: ['data/img/b.png', 'data/img/c.png'], alt: '図2' } },
        ],
      },
    ]);
    expect(items.map((x) => x.svg ?? x.path)).toEqual(['data:svg1', 'data/img/a.png', 'data/img/b.png', 'data/img/c.png']);
    expect(figItems([{ label: '問題', cls: '', blocks: [{ html: 'x' }] }])).toEqual([]);
  });
});

describe('消しゴム：点の間の線分', () => {
  it('点がまばらな線でも、間を消せる', () => {
    const s = anchorStroke('k', 6, [0, 100, 1000, 100], [0]);
    expect(touches(s, [0], [500, 110])).toBe(true);
    expect(touches(s, [0], [500, 140])).toBe(false);
    expect(touches(s, [0], [1100, 100])).toBe(false);
  });
});

describe('書き込み：縮尺と傾きを直した冊子のページの上', () => {
  // 欄いっぱいの紙に、幅 0.4・左端 0.3 で置いた図だけのページ（2つ目の段落。画像の高さは幅の 0.3）
  const tops = [0, 500, 900];
  const page = { k: 0.4, x: 0.3, y: 0, h: 0.12, rot: 0, r: 0.3 };
  const fits = [null, fitOf(0, 2000, page), null];
  const near = (a: number[], b: number[], d = 1e-6) => {
    expect(a.length).toBe(b.length);
    a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(d));
  };
  it('引き伸ばしていたときの線が、同じ図の上に出る', () => {
    // 前は図の真ん中が (1000, 300)。いまは真ん中のまま、上から 300 × 0.4
    const old = { c: 'k' as const, w: 6, a: 1, t: 500, p: [1000, 300, 0, 0, 2000, 600] };
    near(placed(old, fits), [1000, 120, 600, 0, 1400, 240]);
    expect(placed({ a: 0, p: [10, 20] }, fits)).toEqual([10, 20]);
    expect(placed(old, [])).toEqual(old.p);
  });
  it('傾きを戻したページでは、画像の真ん中を中心に線も回る', () => {
    const turned = fitOf(0, 2000, { ...page, rot: 90 });
    // 画像の真ん中は動かず、右の端は真下に来る
    near(placed({ a: 0, p: [1000, 300, 2000, 300] }, [turned]), [1000, 120, 1000, 520]);
  });
  it('前のページの画像のまわりの枠線（太さ 5）の分も合わせる', () => {
    const f = fitOf(0, 2000, { k: 1, x: 0, y: 0, h: 0.3, rot: 0, r: 0.3 }, 5);
    near(placed({ a: 0, p: [5, 5, 1995, 5 + 1990 * 0.3] }, [f]), [0, 0, 2000, 600]);
  });
  it('書いた線は、書いたところにそのまま出る（消しゴムも同じ）', () => {
    for (const rot of [0, 0.8, -1.5]) {
      const fs = [null, fitOf(0, 2000, { ...page, y: 0.01, rot }, 5), null];
      const s = anchorStroke('r', 6, [700, 560, 1000, 620], tops, fs);
      expect(s.a).toBe(1);
      near(placed(s, fs).map((v, i) => (i % 2 ? v + offsetOf(s, tops) : v)), [700, 560, 1000, 620], 1);
      expect(touches(s, tops, [850, 590], undefined, fs)).toBe(true);
      expect(touches(s, tops, [850, 690], undefined, fs)).toBe(false);
    }
  });
  it('紙が欄より狭いとき（前の狭い幅）も、紙の中で縮む', () => {
    const f = fitOf(400, 1200, { k: 0.5, x: 0.25, y: 0, h: 0.5, rot: 0, r: 1 });
    near(placed({ a: 0, p: [400, 0, 1600, 100, 1000, 40] }, [f]), [700, 0, 1300, 50, 1000, 20]);
  });
});
