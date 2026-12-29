import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGES, pickPages } from '../tools/backup-pick.mjs';
import { cardCount, checkFile, isSecret, makeBackup, REC_SUBS, SITE_COLS, SKIP_SUBS, type Docs, type Person, type Reader } from '../src/lib/recordBackup';

const NOW = Date.UTC(2026, 11, 29, 14, 5); // 2026-12-29 23:05（日本時間）
type Db = Record<string, Record<string, Docs>>;
const db = (): Db => ({
  u1: {
    wabun: { 'srs-0': { cards: { a: { due: 1, iv: 2 }, b: { due: 3 } } }, 'srs-1': { cards: { c: { due: 4 } } }, limits: { x: 1 }, key: { k: 'ひみつ' } },
    home: { offer: { code: 'ひみつ' }, days: { d: 1 } },
    kakomon_ink: { 'q1': { s: '線\n改行,"' } },
  },
  u2: { ichimon: { 'srs-0': { cards: { z: { due: 5 } } } } },
  u3: {},
});
const people: Person[] = [
  { uid: 'u1', name: 'あ', email: 'a@example.com', user: { n: 1 } },
  { uid: 'u2', name: '', email: '', user: null },
  { uid: 'u3', name: 'う', email: 'c@example.com', user: {} },
];
const reader = (d: Db, over: Partial<Reader> = {}): Reader => ({
  people: async () => people,
  docs: async (uid, sub) => d[uid][sub] ?? {},
  site: async (c) => (c === 'members' ? { 'a@example.com': { name: 'あ' } } : {}),
  ...over,
});

describe('全員分の記録のバックアップ', () => {
  it('読んだ文書が全部、1つの JSON に入る（鍵と合言葉だけ除く）', async () => {
    const d = db();
    const steps: string[] = [];
    const f = await makeBackup(reader(d), NOW, (a, b) => steps.push(a + '/' + b), 0);
    expect(f.name).toBe('kiroku-backup-20261229-2305.json');
    expect(f.totals).toEqual({ people: 3, empty: 1, docs: 6, cards: 4 });
    expect(steps).toEqual(['0/3', '1/3', '2/3', '3/3']);
    const o = JSON.parse(await f.blob.text());
    expect(o.totals).toEqual(f.totals);
    expect(o.site.members).toEqual({ 'a@example.com': { name: 'あ' } });
    const want = db();
    delete want.u1.wabun.key;
    delete want.u1.home.offer;
    for (const p of people) expect(o.users[p.uid]).toEqual({ name: p.name, email: p.email, user: p.user, subs: want[p.uid] });
    expect(d).toEqual(db()); // 読んだ側は変わらない
    expect(await f.blob.text()).not.toContain('ひみつ');
  });

  it('1つでも読めなければ失敗にする（欠けたファイルを渡さない）。少しの失敗は読み直す', async () => {
    let left = 2;
    const flaky = reader(db(), {
      docs: async (uid, sub) => {
        if (uid === 'u2' && sub === 'ichimon' && left-- > 0) throw new Error('unavailable');
        return db()[uid][sub] ?? {};
      },
    });
    expect((await makeBackup(flaky, NOW, undefined, 0)).totals.cards).toBe(4);
    const dead = reader(db(), { docs: async (uid, sub) => { if (uid === 'u3' && sub === 'today') throw new Error('unavailable'); return {}; } });
    await expect(makeBackup(dead, NOW, undefined, 0)).rejects.toThrow('unavailable');
    await expect(makeBackup(reader(db(), { people: async () => [] }), NOW, undefined, 0)).rejects.toThrow('1人も読めません');
  });

  it('ファイルの中身が読んだものと違えば、確かめるところで止まる', async () => {
    const f = await makeBackup(reader(db()), NOW, undefined, 0);
    await expect(checkFile(f.blob, [], f.totals)).rejects.toThrow('違いました');
    await expect(checkFile(f.blob, ['1:1', '1:1', '1:1'], f.totals)).rejects.toThrow('違いました');
  });

  it('ファイルから、1人分の単語帳をページごとの控えの形で取り出せる（tools/backup-pick.mjs）', async () => {
    const o = JSON.parse(await (await makeBackup(reader(db()), NOW, undefined, 0)).blob.text());
    expect(pickPages(o.users.u1, o.at)).toEqual({ wabun: { app: 'wabun-cards', v: 1, exported: NOW, cards: { a: { due: 1, iv: 2 }, b: { due: 3 }, c: { due: 4 } } } });
    expect(pickPages(o.users.u3, o.at)).toEqual({});
    for (const p of PAGES) expect(readFileSync(new URL(`../${p}/index.html`, import.meta.url), 'utf8')).toContain(`"${p}-cards"`);
  });

  it('単語帳の件数は4ページの cards だけを数える', () => {
    expect(cardCount({ wabun: { a: { cards: { x: 1, y: 1 } }, limits: { n: 1 } }, today: { a: { cards: { z: 1 } } } })).toBe(2);
  });

  it('鍵と合言葉だけが「入れない文書」', () => {
    expect(isSecret('wabun', 'key')).toBe(true);
    expect(isSecret('home', 'offer')).toBe(true);
    expect(isSecret('home', 'days')).toBe(false);
    expect(isSecret('wabun', 'srs-0')).toBe(false);
  });

  // 新しい置き場を作ったのにここに足し忘れると、バックアップから漏れる
  it('コードの中の users/{uid}/ の置き場が、全部 REC_SUBS か SKIP_SUBS に入っている', () => {
    const known = new Set<string>([...REC_SUBS, ...SKIP_SUBS, ...SITE_COLS]);
    const files = readdirSync(new URL('../src', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    const found = new Set<string>();
    for (const f of files) {
      const s = readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
      for (const m of s.matchAll(/'users', *[\w.!]+, *'(\w+)'/g)) found.add(m[1]);
      for (const m of s.matchAll(/users\/\{uid\}\/(\w+)/g)) found.add(m[1]);
      for (const m of s.matchAll(/(?:\bsub:|\bCOL =|_COL =) *'(\w+)'/g)) found.add(m[1]);
    }
    expect([...found].filter((x) => !known.has(x) && x !== 'kakomon_')).toEqual([]);
    for (const x of ['wabun', 'kobun330', 'ichimon', 'today', 'listen', 'mcard', 'kakoset', 'kakoset_ink', 'oldcards']) expect([...found], x).toContain(x);
  });

  it('読む側は、書く・消す関数を使わない', () => {
    for (const f of ['recordBackup', 'recordBackupRead']) {
      const s = readFileSync(new URL(`../src/lib/${f}.ts`, import.meta.url), 'utf8');
      expect(s).not.toMatch(/setDoc|updateDoc|deleteDoc|addDoc|writeBatch|runTransaction/);
    }
    expect(SITE_COLS).toContain('members');
  });
});
