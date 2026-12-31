import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 電波がないときに開く画面の控え（public/sw.js）
const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('public/sw.js');

type Ev = {
  request: { url: string; method: string; mode: string };
  respondWith: (p: Promise<unknown>) => void;
  waitUntil: (p: Promise<unknown>) => void;
};
type Res = { ok: boolean; body: string };
/** 電波の返事：中身・つながらない（null）・返事が来ない（Promise。あとで返す） */
type Net = Res | null | Promise<Res>;

/** sw.js を動かして、ページを開いたとき・ファイルを読むときの控えの出し入れを見る */
function boot(net: (url: string) => Net) {
  const store = new Map<string, unknown>();
  const on: Record<string, (e: Ev) => void> = {};
  const cache = { put: async (k: unknown, v: unknown) => void store.set(typeof k === 'string' ? k : (k as { url: string }).url, v) };
  const self = { addEventListener: (n: string, f: (e: Ev) => void) => (on[n] = f), location: { origin: 'https://x.test' }, skipWaiting() {}, clients: { claim() {} } };
  const caches = { open: async () => cache, match: async (k: unknown) => store.get(typeof k === 'string' ? k : (k as { url: string }).url) };
  const fetch = async (r: string | { url: string }) => {
    const hit = await net(typeof r === 'string' ? r : r.url);
    if (!hit) throw new TypeError('offline');
    return { ...hit, clone: () => hit };
  };
  new Function('self', 'caches', 'fetch', 'Response', src)(self, caches, fetch, { error: () => ({ ok: false, body: 'error' }) });
  /** 開く（navigate）か、ページから読む（それ以外）。返事の Promise と、後ろで続く処理（waitUntil）を返す */
  const go = (path: string, mode: string) => {
    let out: Promise<unknown> | undefined;
    const bg: Promise<unknown>[] = [];
    on.fetch({ request: { url: 'https://x.test/anki-cards/' + path, method: 'GET', mode }, respondWith: (p) => (out = p), waitUntil: (p) => void bg.push(p) });
    return { res: out!.then((r) => (r as Res).body), bg: Promise.all(bg) };
  };
  const open = async (path: string, mode = 'navigate') => {
    const { res, bg } = go(path, mode);
    const body = await res;
    await bg;
    await new Promise((ok) => setTimeout(ok, 0));
    return body;
  };
  return Object.assign(open, { go });
}

describe('電波がないときの控え（sw.js）', () => {
  it('ページごとに別の名前で控える（一問一答を開いたあとに、勉強ホームが一問一答にならない）', async () => {
    let online = true;
    const open = boot((u) => (online ? { ok: true, body: new URL(u).pathname } : null));
    const dirs = [...read('vite.config.ts').matchAll(/URL\('\.\/([a-z0-9]+)\/index\.html'/g)].map((m) => m[1]);
    expect(dirs).toContain('ichimon');
    for (const d of ['', ...dirs.map((x) => x + '/')]) await open(d);
    online = false;
    for (const d of ['', ...dirs.map((x) => x + '/')]) expect(await open(d)).toBe('/anki-cards/' + d);
  });
  it('失敗のページ（404 など）は控えにしない', async () => {
    let state: 'ok' | 'ng' | 'off' = 'ok';
    const open = boot(() => (state === 'off' ? null : { ok: state === 'ok', body: state }));
    await open('');
    state = 'ng';
    expect(await open('')).toBe('ng');
    state = 'off';
    expect(await open('')).toBe('ok');
  });

  describe('電波が弱く返事が来ないとき（2026-12-31）', () => {
    afterEach(() => vi.useRealTimers());
    /** 返事が来ない電波（release で返す） */
    const slow = () => {
      let release: (r: Res) => void = () => {};
      const p = new Promise<Res>((ok) => (release = ok));
      return { p, release: (r: Res) => release(r) };
    };

    it.each([
      ['開くページ', '', 'navigate'],
      ['カードのデータ', 'chiri/data.bin', 'cors'],
    ])('%s：控えがあれば4秒で控えを出し、あとから届いた最新を次のために控える', async (_, path, mode) => {
      let state: 'ok' | 'slow' = 'ok';
      let s = slow();
      const open = boot(() => (state === 'ok' ? { ok: true, body: 'v1' } : s.p));
      expect(await open(path, mode)).toBe('v1');
      vi.useFakeTimers();
      state = 'slow';
      const { res, bg } = open.go(path, mode);
      let got = '';
      void res.then((b) => (got = b));
      await vi.advanceTimersByTimeAsync(3900);
      expect(got).toBe('');
      await vi.advanceTimersByTimeAsync(200);
      expect(got).toBe('v1');
      s.release({ ok: true, body: 'v2' });
      await bg;
      vi.useRealTimers();
      // 最新が控えになっている（次に返事が来ないときは v2 を出す）
      s = slow();
      vi.useFakeTimers();
      const again = open.go(path, mode);
      await vi.advanceTimersByTimeAsync(4100);
      expect(await again.res).toBe('v2');
    });

    it('控えがなければ、4秒たっても最新を待つ', async () => {
      vi.useFakeTimers();
      const s = slow();
      const open = boot(() => s.p);
      const { res } = open.go('', 'navigate');
      let got = '';
      void res.then((b) => (got = b));
      await vi.advanceTimersByTimeAsync(10000);
      expect(got).toBe('');
      s.release({ ok: true, body: 'late' });
      await vi.advanceTimersByTimeAsync(0);
      expect(got).toBe('late');
    });

    it('4秒より前に返事が来れば最新を使う（遅いだけの電波では控えに替えない）', async () => {
      let state: 'ok' | 'slow' = 'ok';
      const s = slow();
      const open = boot(() => (state === 'ok' ? { ok: true, body: 'v1' } : s.p));
      await open('');
      vi.useFakeTimers();
      state = 'slow';
      const { res } = open.go('', 'navigate');
      await vi.advanceTimersByTimeAsync(3000);
      s.release({ ok: true, body: 'v2' });
      await vi.advanceTimersByTimeAsync(5000);
      expect(await res).toBe('v2');
    });

    it('新しい版の確かめ（version.json）は控えに替えず返事を待つ', async () => {
      let state: 'ok' | 'slow' = 'ok';
      const s = slow();
      const open = boot(() => (state === 'ok' ? { ok: true, body: 'v1' } : s.p));
      await open('version.json', 'cors');
      vi.useFakeTimers();
      state = 'slow';
      const { res } = open.go('version.json', 'cors');
      let got = '';
      void res.then((b) => (got = b));
      await vi.advanceTimersByTimeAsync(10000);
      expect(got).toBe('');
      s.release({ ok: true, body: 'v2' });
      await vi.advanceTimersByTimeAsync(0);
      expect(got).toBe('v2');
    });
  });
});
