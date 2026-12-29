import { describe, expect, it } from 'vitest';
import { beforeDecide } from '../src/today/decide';
import { decidedOff, EMPTY_DAY, readDay, type DayList, type Entry } from '../src/today/logic';
import { applyPatch, diffDay } from '../src/today/patch';

// 今日やること：変えた所だけを保存する（src/today/patch.ts・dayBox.ts）と、選び直し（src/today/decide.ts）
const free = (id: string, done = false): Entry => ({ id, k: 'free', t: id, done });
const day = (p: Partial<DayList>): DayList => ({ ...EMPTY_DAY, ...p });
const ids = (d: DayList) => d.items.map((e) => e.id);
const off = { sig: 's', took: ['a'], no: [], skip: false, fix: true };

describe('今日やること：変えた所だけを保存する', () => {
  it('変わっていなければ何も保存しない', () => {
    const d = day({ items: [free('a')], meta: { a: { p: 1 } }, off });
    expect(diffDay(d, { ...d, items: [free('a')], meta: { a: { p: 1 } } })).toBeNull();
  });
  it('古い表示で○を付けても、別の端末で足した項目・決めた案・目安は残る（A4）', () => {
    const seen = day({ items: [free('a')] });
    const server = day({ items: [free('a'), free('b'), free('c')], hide: ['h'], off, meta: { b: { m: 30, p: 1 } }, snap: [{ l: 'b', d: false }], koff: off });
    const p = diffDay(seen, { ...seen, items: [free('a', true)] })!;
    expect(p).toEqual({ edit: [free('a', true)] });
    expect(applyPatch(server, p)).toEqual({ ...server, items: [free('a', true), free('b'), free('c')] });
  });
  it('まだ読めていない（空に見える）画面で足しても、保存してある分は減らない（A3・A4）', () => {
    const p = diffDay(EMPTY_DAY, day({ items: [free('new')] }))!;
    expect(ids(applyPatch(day({ items: [free('a'), free('b')], off }), p))).toEqual(['a', 'b', 'new']);
    expect(applyPatch(day({ items: [free('a')], off }), p).off).toEqual(off);
  });
  it('外した項目は外れ、別の端末で外した項目を変えていても戻さない', () => {
    const a = day({ items: [free('a'), free('b')], hide: ['x'], show: ['s'], meta: { a: { p: 1 }, b: { p: 2 } } });
    const p = diffDay(a, { ...a, items: [free('b', true)], hide: ['y'], show: [], meta: { b: { p: 2 } } })!;
    expect(applyPatch(a, p)).toEqual({ ...a, items: [free('b', true)], hide: ['y'], show: [], meta: { b: { p: 2 } } });
    expect(ids(applyPatch(day({ items: [free('c')] }), p))).toEqual(['c']);
  });
  it('送り直しても二重にならない', () => {
    const a = day({ items: [free('a')], hide: ['h'] });
    const p = diffDay(a, { ...a, items: [free('a', true), free('n')], hide: ['h', 'i'], off, snap: [{ l: 'n', d: false }] })!;
    const once = applyPatch(a, p);
    expect(applyPatch(once, p)).toEqual(once);
    expect(applyPatch(once, JSON.parse(JSON.stringify(p)))).toEqual(once); // 端末の控えから読んでも同じ
    expect(readDay(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
});

describe('今日やること：案の選び直し', () => {
  const offer = { day: '2026-12-29', items: ['x', 'y', 'z'], mins: [null, null, null], note: '' };
  it('○から×にした案の項目は外れ、前の番号は残らない', () => {
    const list = day({ items: [free('x'), free('y'), free('mine')], meta: { x: { p: 1, m: 30 }, y: { p: 2 }, deck: { p: 3, m: 10 } }, show: ['deck'] });
    const d = beforeDecide(list, ['x', 'deck']);
    expect(ids(d)).toEqual(['y', 'mine']);
    expect(d.meta).toEqual({});
    expect(d.show).toEqual([]);
    expect(decidedOff(offer, { ...off, sig: '', took: ['x', 'y'], fix: false }, ['y', 'z'], ['x']).order).toEqual(['y', 'z']);
  });
  it('目安の分は残し、済みにした自分の項目は外さない', () => {
    const list = day({ items: [free('x', true), free('y')], meta: { x: { p: 1, m: 30 }, y: { p: 2, m: 20 } } });
    const d = beforeDecide(list, ['x']);
    expect(ids(d)).toEqual(['x', 'y']);
    expect(d.meta).toEqual({ x: { m: 30 }, y: { m: 20 } });
  });
});
