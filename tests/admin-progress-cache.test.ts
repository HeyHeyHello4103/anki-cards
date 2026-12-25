import { describe, expect, it } from 'vitest';
import { parseProgressCache, type ProgressCache } from '../src/lib/adminProgressCache';

const cache = (): ProgressCache => ({
  by: 'admin1',
  at: 1000,
  base: [
    { uid: 'u1', email: 'a@example.com', label: 'Aさん', kyotsuAt: 5 },
    { uid: 'u2', email: '', label: '名前のわからない利用者（u2）', kyotsuAt: 0 },
  ],
  homeAt: { u1: 10, u2: 0 },
  members: { 'a@example.com': { role: 'member', name: 'Aさん' } },
});

describe('管理 → 学習状況 の一覧の控え', () => {
  it('書いた管理者なら、そのまま読み戻せる', () => {
    expect(parseProgressCache(JSON.stringify(cache()), 'admin1')).toEqual(cache());
  });
  it('別の管理者・ログインしていないときは使わない', () => {
    expect(parseProgressCache(JSON.stringify(cache()), 'admin2')).toBeNull();
    expect(parseProgressCache(JSON.stringify(cache()), '')).toBeNull();
  });
  it('ない・壊れているときは null', () => {
    expect(parseProgressCache(null, 'admin1')).toBeNull();
    expect(parseProgressCache('{', 'admin1')).toBeNull();
    expect(parseProgressCache(JSON.stringify({ ...cache(), base: 'x' }), 'admin1')).toBeNull();
    expect(parseProgressCache(JSON.stringify({ ...cache(), base: [{ uid: 1 }] }), 'admin1')).toBeNull();
  });
  it('ホームを開いた時刻が欠けている人がいれば、控えごと使わない（全員そろったときだけ書くため）', () => {
    expect(parseProgressCache(JSON.stringify({ ...cache(), homeAt: { u1: 10 } }), 'admin1')).toBeNull();
  });
  it('形のおかしい名簿の行は落とす', () => {
    const c = parseProgressCache(JSON.stringify({ ...cache(), members: { ...cache().members, 'x@example.com': { role: 'boss' } } }), 'admin1');
    expect(Object.keys(c!.members)).toEqual(['a@example.com']);
  });
});
