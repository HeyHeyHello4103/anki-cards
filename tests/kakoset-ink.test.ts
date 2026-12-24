import { describe, expect, it } from 'vitest';
import { anchorStroke, canDraw, cleanArch, cleanStrokes, fingerScrolls, offsetOf, pickAnchor, touches } from '../src/kakoset/ink';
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
  it('「読む」はペンだけ', () => {
    for (const pen of [false, true]) {
      expect(canDraw('pen', 'read', pen, false)).toBe(true);
      expect(canDraw('touch', 'read', pen, true)).toBe(false);
      expect(canDraw('mouse', 'read', pen, true)).toBe(false);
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
