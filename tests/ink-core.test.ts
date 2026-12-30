import { describe, expect, it } from 'vitest';
import { PENCIL_KEY, FINGER_KEY, PEN_COLOR, PENS, strokePath, utf8Len } from '../src/lib/inkCore';

// 書き込みの道具の共通のファイル（過去問演習の src/ink-core.ts と一字一句同じ。tests/shared-copies が確かめる）
const rec = () => {
  const log: (string | number)[][] = [];
  const f = (n: string) => (...a: number[]) => void log.push([n, ...a]);
  return { log, ctx: { beginPath: f('beginPath'), moveTo: f('moveTo'), lineTo: f('lineTo'), quadraticCurveTo: f('quadraticCurveTo') } };
};

describe('書き込みの道具の共通のファイル', () => {
  it('ペンの色と、端末に覚える名前（過去問演習と同じ名前）', () => {
    expect(PENS).toEqual(['k', 'r', 'b', 'y']);
    expect(PEN_COLOR.k).toBe('#1D2024');
    expect([PENCIL_KEY, FINGER_KEY]).toEqual(['ks:pencil', 'ks:finger']);
  });
  it('1点だけの線は、ごく短い線にして点として出す', () => {
    const r = rec();
    strokePath(r.ctx, [10, 20], 5);
    expect(r.log).toEqual([['beginPath'], ['moveTo', 10, 25], ['lineTo', 10.01, 25]]);
  });
  it('2点は直線、3点からは点と点の真ん中を通る2次曲線でつなぐ（dy を省くと 0）', () => {
    const a = rec();
    strokePath(a.ctx, [0, 0, 10, 0]);
    expect(a.log).toEqual([['beginPath'], ['moveTo', 0, 0], ['lineTo', 10, 0]]);
    const b = rec();
    strokePath(b.ctx, [0, 0, 10, 10, 20, 0, 30, 10], 100);
    expect(b.log).toEqual([
      ['beginPath'],
      ['moveTo', 0, 100],
      ['quadraticCurveTo', 10, 110, 15, 105],
      ['quadraticCurveTo', 20, 100, 25, 105],
      ['lineTo', 30, 110],
    ]);
  });
  it('UTF-8 のバイト数は TextEncoder と同じ（壊れた代用対は3バイトで数える）', () => {
    for (const s of ['', 'abc', 'é', 'あ', '😀', '書き込み😀é', JSON.stringify({ p: [1, 2], c: 'k' })]) expect(utf8Len(s)).toBe(new TextEncoder().encode(s).length);
    expect(utf8Len('\ud83d')).toBe(3);
    expect(utf8Len('\ud83dx')).toBe(4);
  });
});
