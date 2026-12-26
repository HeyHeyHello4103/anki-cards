// 過去問セットの書き込みを保存先に送れる大きさと、入りきらないときのこの端末の控え（src/kakoset/ink.ts・inkStore.ts）
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fsSize, INK_EXTRA, INK_MAX_BYTES, inkFits, utf8Len, type Stroke } from '../src/kakoset/ink';

vi.mock('../src/lib/firebase', () => ({ db: {} }));
const fake = vi.hoisted(() => ({ doc: null as Record<string, unknown> | null }));
vi.mock('firebase/firestore', () => ({
  doc: (...a: unknown[]) => a.slice(1).join('/'),
  getDoc: async () => ({ exists: () => !!fake.doc, data: () => fake.doc }),
  setDoc: async () => undefined,
  writeBatch: () => ({ set() {}, commit: async () => undefined }),
  arrayUnion: (...a: unknown[]) => a,
}));
const { dropInkLocal, loadInk, readInkLocal, saveInkLocal } = await import('../src/kakoset/inkStore');

const stroke = (n: number): Stroke => ({ c: 'k', w: 5, a: 3, t: 120, p: Array.from({ length: n }, (_, i) => 100 + i) });

describe('Firestore での大きさ', () => {
  it('文字列は UTF-8 のバイト数 + 1、数は 8、配列は和、map はキーと値の和', () => {
    expect(utf8Len('あa😀')).toBe(3 + 1 + 4);
    expect(fsSize('k')).toBe(2);
    expect(fsSize(5)).toBe(8);
    expect(fsSize(true)).toBe(1);
    expect(fsSize(null)).toBe(1);
    expect(fsSize([1, 2, 3])).toBe(24);
    // c:2+2, w:2+8, a:2+8, t:2+8, p:2+8×40
    expect(fsSize(stroke(40))).toBe(4 + 10 + 10 + 10 + 2 + 320);
  });
  it('エミュレータで確かめた境目：線 2945 本は入り、2946 本は断られる（名前 + 中身 + 32 > 1 MiB）', () => {
    const name = ['users', 'abcdefghijklmnopqrstuvwxyz12', 'kakoset_ink', 'set1~p1'].reduce((a, s) => a + s.length + 1, 0) + 16;
    const size = (n: number) => name + fsSize({ s: Array(n).fill(stroke(40)), upd: 1 }) + 32;
    expect(size(2945)).toBeLessThanOrEqual(1048576);
    expect(size(2946)).toBeGreaterThan(1048576);
    // 送る前に止める本数は、断られる本数より少ない
    expect(inkFits(Array(2945).fill(stroke(40)))).toBe(false);
    const ok = Math.floor((INK_MAX_BYTES - INK_EXTRA) / fsSize(stroke(40)));
    expect(inkFits(Array(ok).fill(stroke(40)))).toBe(true);
    expect(inkFits(Array(ok + 1).fill(stroke(40)))).toBe(false);
    expect(size(ok)).toBeLessThan(1048576 - 40000);
  });
  it('前の上限（JSON の文字数 240000）より2倍以上書ける', () => {
    const perStroke = JSON.stringify(stroke(40)).length + 1;
    const before = Math.floor(240000 / perStroke);
    const after = Math.floor((INK_MAX_BYTES - INK_EXTRA) / fsSize(stroke(40)));
    expect(after / before).toBeGreaterThan(2);
  });
});

describe('この端末の控え', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
    fake.doc = null;
  });
  it('残して読める・保存先に入った時刻より古い控えだけ消す', () => {
    expect(saveInkLocal('u', 'x', [stroke(4)], 100)).toBe(true);
    expect(readInkLocal('u', 'x')).toEqual({ s: [stroke(4)], upd: 100 });
    dropInkLocal('u', 'x', 99); // あとから書いた控えは残す
    expect(readInkLocal('u', 'x')?.upd).toBe(100);
    dropInkLocal('u', 'x', 100);
    expect(readInkLocal('u', 'x')).toBeNull();
  });
  it('残せないとき（容量いっぱい）は false', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} });
    expect(saveInkLocal('u', 'x', [stroke(4)], 1)).toBe(false);
  });
  it('控えが保存先より新しければ、そちらを出す', async () => {
    fake.doc = { s: [stroke(2)], upd: 50, arch: [1] };
    saveInkLocal('u', 'x', [stroke(2), stroke(4)], 100);
    const d = await loadInk('u', 'x');
    expect(d).toEqual({ s: [stroke(2), stroke(4)], upd: 100, arch: [1], local: true });
    expect(readInkLocal('u', 'x')).not.toBeNull();
  });
  it('保存先のほうが新しければ保存先を出し、古い控えは消す', async () => {
    fake.doc = { s: [stroke(2)], upd: 200 };
    saveInkLocal('u', 'x', [stroke(4)], 100);
    const d = await loadInk('u', 'x');
    expect(d).toEqual({ s: [stroke(2)], upd: 200, arch: [] });
    expect(readInkLocal('u', 'x')).toBeNull();
  });
  it('控えがなければ今までどおり', async () => {
    fake.doc = { s: [stroke(2)], upd: 200 };
    expect(await loadInk('u', 'x')).toEqual({ s: [stroke(2)], upd: 200, arch: [] });
  });
});
