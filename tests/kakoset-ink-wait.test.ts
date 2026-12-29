// 過去問セットの書き込み：保存先を読めていないあいだに書いた分で、前の書き込みを消さない（src/kakoset/ink.ts・inkStore.ts・Ink.tsx。2026-12-29）
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeStrokes, type Stroke } from '../src/kakoset/ink';

vi.mock('../src/lib/firebase', () => ({ db: {} }));
const fake = vi.hoisted(() => ({ docs: {} as Record<string, Record<string, unknown>>, offline: false }));
vi.mock('firebase/firestore', () => ({
  doc: (...a: unknown[]) => a.slice(1).join('/'),
  getDoc: async (k: string) => {
    if (fake.offline) throw new Error('client is offline');
    return { exists: () => !!fake.docs[k], data: () => fake.docs[k] };
  },
  setDoc: async (k: string, v: Record<string, unknown>) => void (fake.docs[k] = { ...fake.docs[k], ...v }),
  writeBatch: () => ({ set() {}, commit: async () => undefined }),
  arrayUnion: (...a: unknown[]) => a,
}));
const { dropInkWait, readInkWait, saveInkWait, syncInkWait } = await import('../src/kakoset/inkStore');

const st = (x: number, c: Stroke['c'] = 'k'): Stroke => ({ c, w: 6, a: 0, t: 10, p: [x, 1, x, 9] });
const at = (id: string) => `users/u/kakoset_ink/${id}`;
let m: Map<string, string>;
beforeEach(() => {
  m = new Map();
  // Object.keys(localStorage) でキーが並ぶ本物と同じ形
  vi.stubGlobal(
    'localStorage',
    new Proxy({} as Storage, {
      get: (_, k) =>
        k === 'getItem' ? (x: string) => m.get(x) ?? null : k === 'setItem' ? (x: string, v: string) => void m.set(x, v) : k === 'removeItem' ? (x: string) => void m.delete(x) : undefined,
      ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    }),
  );
  fake.docs = {};
  fake.offline = false;
});

describe('線を合わせる', () => {
  it('同じ線は1本にして、どちらの線も残す（色が違えば別の線）', () => {
    expect(mergeStrokes([st(1), st(2)], [st(2), st(3), st(1, 'r')])).toEqual([st(1), st(2), st(3), st(1, 'r')]);
    expect(mergeStrokes([], [st(1)])).toEqual([st(1)]);
    expect(mergeStrokes([st(1)], [])).toEqual([st(1)]);
  });
});

describe('読めていないあいだの控え', () => {
  it('残して読める・線がなくなれば消す・古い時刻の分だけ消す', () => {
    expect(saveInkWait('u', 's~p', [st(1)], 100)).toBe(true);
    expect(readInkWait('u', 's~p')).toEqual({ s: [st(1)], upd: 100 });
    dropInkWait('u', 's~p', 99);
    expect(readInkWait('u', 's~p')?.upd).toBe(100);
    dropInkWait('u', 's~p', 100);
    expect(readInkWait('u', 's~p')).toBeNull();
    saveInkWait('u', 's~p', [st(1)], 100);
    saveInkWait('u', 's~p', [], 101);
    expect(m.size).toBe(0);
  });
  it('この端末に書けなくても、開いているあいだは覚えておく', () => {
    const f = m.set.bind(m);
    m.set = () => {
      throw new Error('QuotaExceededError');
    };
    expect(saveInkWait('u', 's~q', [st(1)], 100)).toBe(false);
    expect(readInkWait('u', 's~q')?.s).toEqual([st(1)]);
    m.set = f;
    dropInkWait('u', 's~q');
    expect(readInkWait('u', 's~q')).toBeNull();
  });
  it('ほかの問題の控えは、前の書き込みと合わせて送り、送れたら消す（開いている問題・ほかの人の分は触らない）', async () => {
    fake.docs[at('s~a')] = { s: [st(1)], upd: 5, arch: [1] };
    saveInkWait('u', 's~a', [st(2)], 100);
    saveInkWait('u', 's~open', [st(3)], 100);
    saveInkWait('v', 's~a', [st(4)], 100);
    await syncInkWait('u', 's~open');
    expect(fake.docs[at('s~a')]).toMatchObject({ s: [st(1), st(2)], arch: [1] });
    expect(readInkWait('u', 's~a')).toBeNull();
    expect(fake.docs[at('s~open')]).toBeUndefined();
    expect(readInkWait('u', 's~open')).not.toBeNull();
    expect(readInkWait('v', 's~a')).not.toBeNull();
  });
  it('電波がなければ、控えはそのまま', async () => {
    saveInkWait('u', 's~a', [st(2)], 100);
    fake.offline = true;
    await syncInkWait('u', '');
    expect(readInkWait('u', 's~a')?.s).toEqual([st(2)]);
    expect(fake.docs).toEqual({});
  });
});

describe('画面（Ink.tsx）', () => {
  const src = readFileSync(new URL('../src/kakoset/Ink.tsx', import.meta.url), 'utf8');
  const part = (a: string, b: string) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  it('読めるまでは保存先に書かない', () => {
    const f = part('const flush = useCallback', 'const changed = useCallback');
    expect(f.indexOf('if (!S.ready) {')).toBeGreaterThan(0);
    expect(f.indexOf('if (!S.ready) {')).toBeLessThan(f.indexOf('saveInk(uid, myId'));
    expect(f).toContain('saveInkWait(uid, myId, S.strokes, upd)');
  });
  it('読めるまでは「白紙から解き直す」でしまわない', () => {
    const f = part('const archive = (n: number)', 'const view = (n: number');
    expect(f.indexOf('if (!S.ready) {')).toBeGreaterThan(0);
    expect(f.indexOf('if (!S.ready) {')).toBeLessThan(f.indexOf('archiveInk('));
  });
});
