import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage, parseSpectate, passThrough, SPECTATE_KEY, SPECTATE_MAX_MS } from '../src/lib/spectate';

// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts・src/lib/firestoreGuard.ts）

describe('見るだけモードの印', () => {
  const now = 1_800_000_000_000;
  const ok = { uid: 'friend', name: '友人', email: 'f@example.com', by: 'admin', at: now - 1000 };
  it('キーの名前は変えない（共通テスト過去問演習の src/spectate.js も読む）', () => {
    expect(SPECTATE_KEY).toBe('anki-spectate');
  });
  it('そろっていればそのまま返す', () => {
    expect(parseSpectate(JSON.stringify(ok), now)).toEqual(ok);
  });
  it('名前がなければ「利用者」', () => {
    expect(parseSpectate(JSON.stringify({ ...ok, name: '' }), now)?.name).toBe('利用者');
  });
  it('見る人・始めた管理者・時刻のどれかがなければ使わない', () => {
    expect(parseSpectate(null, now)).toBeNull();
    expect(parseSpectate('{', now)).toBeNull();
    expect(parseSpectate(JSON.stringify({ ...ok, uid: '' }), now)).toBeNull();
    expect(parseSpectate(JSON.stringify({ ...ok, by: undefined }), now)).toBeNull();
    expect(parseSpectate(JSON.stringify({ ...ok, at: 'x' }), now)).toBeNull();
  });
  it('自分自身は見るだけにしない', () => {
    expect(parseSpectate(JSON.stringify({ ...ok, uid: 'admin' }), now)).toBeNull();
  });
  it('3時間たったら切れる（先の時刻もおかしいので使わない）', () => {
    expect(parseSpectate(JSON.stringify({ ...ok, at: now - SPECTATE_MAX_MS + 1 }), now)).not.toBeNull();
    expect(parseSpectate(JSON.stringify({ ...ok, at: now - SPECTATE_MAX_MS }), now)).toBeNull();
    expect(parseSpectate(JSON.stringify({ ...ok, at: now + 60_000 }), now)).toBeNull();
  });
});

function fakeReal() {
  const m = new Map<string, string>();
  return {
    m,
    s: {
      getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    } as unknown as Storage,
  };
}

describe('見るだけモードの端末の保存', () => {
  it('ログイン・Firestore のタブの印・表示・鍵だけが本物に行く', () => {
    for (const k of ['anki-home', 'kk-login', 'kk:theme', 'wabun-cards-key', 'chiri-cards-key', 'firebase:authUser:x', 'firestore_clients_x', 'anki-member:u', 'kk-gate:u', 'kobun330-key:u', 'ichimon-key:u', 'listen-key:u', 'listen-key2:u', 'rashinban-key:u'])
      expect(passThrough(k)).toBe(true);
    // 学習の記録・画面の設定はどれも本物に行かない
    for (const k of ['wabun-cards-v1', 'kk:u1:ktx:q', 'todai-listening-marks-v1', 'anki-home-layout:u', 'anki-home-goals:u', 'today:open', 'seen2:u', 'kk-who:u', 'listen-sync:u', 'ks:pen', 'sections:a_b', 'kk-teisei-auto'])
      expect(passThrough(k)).toBe(false);
  });
  it('記録は本物に書かず、本物の記録も見せない（はじめは空）', () => {
    const r = fakeReal();
    r.m.set('wabun-cards-v1', '管理者の記録');
    const ls = memoryStorage(r.s);
    expect(ls.getItem('wabun-cards-v1')).toBeNull();
    ls.setItem('wabun-cards-v1', '見る人の記録');
    expect(ls.getItem('wabun-cards-v1')).toBe('見る人の記録');
    expect(r.m.get('wabun-cards-v1')).toBe('管理者の記録');
    ls.removeItem('wabun-cards-v1');
    expect(r.m.get('wabun-cards-v1')).toBe('管理者の記録');
  });
  it('鍵などは本物を読み書きする', () => {
    const r = fakeReal();
    r.m.set('wabun-cards-key', 'K');
    const ls = memoryStorage(r.s);
    expect(ls.getItem('wabun-cards-key')).toBe('K');
    ls.setItem('kobun330-key:u', 'K2');
    expect(r.m.get('kobun330-key:u')).toBe('K2');
  });
  it('length・key・Object.keys・プロパティでの読み書きも中だけで数える', () => {
    const ls = memoryStorage(fakeReal().s);
    ls.setItem('a', '1');
    ls.setItem('b', '2');
    ls.setItem('kk:theme', 'dark');
    expect(ls.length).toBe(2);
    expect([ls.key(0), ls.key(1), ls.key(2)]).toEqual(['a', 'b', null]);
    expect(Object.keys(ls)).toEqual(['a', 'b']);
    expect((ls as unknown as Record<string, string>).a).toBe('1');
    (ls as unknown as Record<string, string>).c = '3';
    expect(ls.getItem('c')).toBe('3');
    ls.clear();
    expect(ls.length).toBe(0);
  });
});

describe('見るだけモードでは Firestore に書かない（src/lib/firestoreGuard.ts）', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('@firebase/firestore');
    vi.doUnmock('../src/lib/spectate');
  });
  async function load(spec: boolean) {
    const real = {
      setDoc: vi.fn(() => Promise.resolve('real')),
      updateDoc: vi.fn(() => Promise.resolve('real')),
      deleteDoc: vi.fn(() => Promise.resolve('real')),
      addDoc: vi.fn(() => Promise.resolve('real')),
      writeBatch: vi.fn(() => 'realBatch'),
      runTransaction: vi.fn(() => Promise.resolve('real')),
      getDoc: vi.fn(() => Promise.resolve('snap')),
      doc: vi.fn(() => 'newRef'),
      onSnapshot: vi.fn(),
    };
    vi.doMock('@firebase/firestore', () => real);
    vi.doMock('../src/lib/spectate', () => ({ spectating: () => spec }));
    const g = await import('../src/lib/firestoreGuard');
    return { g: g as unknown as Record<string, (...a: unknown[]) => unknown>, real };
  }
  it('ふだんは元の関数をそのまま呼ぶ', async () => {
    const { g, real } = await load(false);
    expect(await g.setDoc('ref', { a: 1 })).toBe('real');
    expect(await g.updateDoc('ref', { a: 1 })).toBe('real');
    expect(await g.deleteDoc('ref')).toBe('real');
    expect(await g.addDoc('col', { a: 1 })).toBe('real');
    expect(g.writeBatch('db')).toBe('realBatch');
    expect(await g.runTransaction('db', async () => 1)).toBe('real');
    expect(real.setDoc).toHaveBeenCalledTimes(1);
    expect(g.onSnapshot).toBe(real.onSnapshot);
  });
  it('見るだけモードでは何も書かずに終わる（失敗にもしない）', async () => {
    const { g, real } = await load(true);
    await expect(g.setDoc('ref', { a: 1 }, { merge: true })).resolves.toBeUndefined();
    await expect(g.updateDoc('ref', { a: 1 })).resolves.toBeUndefined();
    await expect(g.deleteDoc('ref')).resolves.toBeUndefined();
    await expect(g.addDoc('col', { a: 1 })).resolves.toBe('newRef');
    const b = g.writeBatch('db') as { set: (...a: unknown[]) => unknown; update: (...a: unknown[]) => unknown; delete: (...a: unknown[]) => unknown; commit: () => Promise<void> };
    expect(b.set('r', {})).toBe(b);
    b.update('r', {});
    b.delete('r');
    await expect(b.commit()).resolves.toBeUndefined();
    const got = await g.runTransaction('db', async (tx: { get: (r: unknown) => Promise<unknown>; set: (...a: unknown[]) => unknown; update: (...a: unknown[]) => unknown }) => {
      const s = await tx.get('ref');
      tx.set('ref', {});
      tx.update('ref', {});
      return s;
    });
    expect(got).toBe('snap');
    for (const f of ['setDoc', 'updateDoc', 'deleteDoc', 'addDoc', 'writeBatch', 'runTransaction'] as const) expect(real[f]).not.toHaveBeenCalled();
  });
});

describe('どのページも書き込みの見張りを通る', () => {
  const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const files = (dir: string): string[] =>
    readdirSync(new URL('../' + dir, import.meta.url)).flatMap((n) => {
      const p = join(dir, n);
      return statSync(new URL('../' + p, import.meta.url)).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });
  it('firebase/firestore を差し替えている（vite.config.ts）', () => {
    expect(read('vite.config.ts')).toContain("alias: [{ find: /^firebase\\/firestore$/, replacement: fileURLToPath(new URL('./src/lib/firestoreGuard.ts', import.meta.url)) }]");
  });
  it('@firebase/firestore・firestore/lite を直接読み込むのは見張りだけ', () => {
    for (const f of files('src')) {
      if (f.endsWith('firestoreGuard.ts')) continue;
      const s = read(f);
      expect(s, f).not.toMatch(/from '@firebase\/firestore'|firebase\/firestore\/lite/);
    }
  });
  it('入口はほかより先に見るだけモードを読み込む（端末の保存を先に差し替える）', () => {
    const firstImport = (f: string) => read(f).split('\n').find((l) => l.startsWith('import '));
    for (const f of ['src/main.tsx', 'src/wabun/bridge.ts', 'src/chiri/bridge.ts', 'src/listen/bridge.ts']) {
      expect(firstImport(f), f).toMatch(/from '\.\.?\/lib\/spectate'|from '\.\/lib\/spectate'/);
    }
    // 古文漢文・一問一答は src/lib/kke1CardPage.ts をいちばん先に読み、そこがいちばん先に見るだけモードを読む
    for (const f of ['src/kobun330/bridge.ts', 'src/ichimon/bridge.ts']) {
      expect(firstImport(f), f).toMatch(/from '\.\.\/lib\/kke1CardPage'/);
    }
    expect(firstImport('src/lib/kke1CardPage.ts')).toMatch(/from '\.\/spectate'/);
    // 共通の部分（bridgeCommon）は見るだけモードを読まない（羅針盤は見るだけモードを使わないため。使うページが先に読む）
    expect(read('src/lib/bridgeCommon.ts')).not.toMatch(/spectate'/);
  });
});
