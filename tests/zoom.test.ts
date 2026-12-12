import { describe, expect, it } from 'vitest';
import { clampPos, clampScale, fitWidth, MAX_SCALE, zoomAt } from '../src/lib/zoom';

describe('図の拡大（src/lib/zoom.ts）', () => {
  it('倍率は 1〜MAX_SCALE', () => {
    expect(clampScale(0.3)).toBe(1);
    expect(clampScale(3)).toBe(3);
    expect(clampScale(99)).toBe(MAX_SCALE);
  });

  it('台より小さい図は真ん中、大きい図は端が内側に入らない', () => {
    expect(clampPos(123, 200, 400)).toBe(100);
    expect(clampPos(50, 800, 400)).toBe(0);
    expect(clampPos(-600, 800, 400)).toBe(-400);
    expect(clampPos(-150, 800, 400)).toBe(-150);
  });

  it('指の間（カーソル）の点は拡大しても動かない', () => {
    const [tx, ty] = zoomAt(10, 20, 1, 2.5, 110, 70);
    // 拡大前に (110,70) にあった図の点：図の中の (100,50)/1。拡大後も (110,70) にある
    expect(tx + 100 * 2.5).toBeCloseTo(110);
    expect(ty + 50 * 2.5).toBeCloseTo(70);
  });

  it('台におさめる幅は、横長なら幅で、縦長なら高さで決まる', () => {
    expect(fitWidth(432, 832, 0.5)).toBe(400); // 横長：幅 400（余白16ずつ）
    expect(fitWidth(1032, 532, 1)).toBe(500); // 正方形：高さ 500 に合わせる
  });
});
