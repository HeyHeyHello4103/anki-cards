import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

// 電波がないときに開く画面の控え（public/sw.js）
const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('public/sw.js');

type Ev = { request: { url: string; method: string; mode: string }; respondWith: (p: Promise<unknown>) => void };

/** sw.js を動かして、ページを開いたときの控えの出し入れを見る */
function boot(net: (url: string) => { ok: boolean; body: string } | null) {
  const store = new Map<string, unknown>();
  const on: Record<string, (e: Ev) => void> = {};
  const cache = { put: async (k: unknown, v: unknown) => void store.set(typeof k === 'string' ? k : (k as { url: string }).url, v) };
  const self = { addEventListener: (n: string, f: (e: Ev) => void) => (on[n] = f), location: { origin: 'https://x.test' }, skipWaiting() {}, clients: { claim() {} } };
  const caches = { open: async () => cache, match: async (k: unknown) => store.get(typeof k === 'string' ? k : (k as { url: string }).url) };
  const fetch = async (r: string | { url: string }) => {
    const hit = net(typeof r === 'string' ? r : r.url);
    if (!hit) throw new TypeError('offline');
    return { ...hit, clone: () => hit };
  };
  new Function('self', 'caches', 'fetch', 'Response', src)(self, caches, fetch, { error: () => ({ ok: false, body: 'error' }) });
  return async (path: string) => {
    let out: Promise<unknown> | undefined;
    on.fetch({ request: { url: 'https://x.test/anki-cards/' + path, method: 'GET', mode: 'navigate' }, respondWith: (p) => (out = p) });
    const r = (await out) as { body: string };
    await new Promise((ok) => setTimeout(ok, 0));
    return r.body;
  };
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
});
