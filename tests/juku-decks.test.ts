// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { closeCards } from './cards/harness';
import { runPage } from './cards/page';

// 英熟語を「和訳表現」（英→日）と「英訳表現」（日→英）の2つのデッキにする（本人の希望・2026-12-28。docs/WABUN.md）
type Sense = { m: string; e?: string; j?: string };
type Card = { id: string; sec: string; imp: string; h: string; m: string; e: string; j: string; n?: string; q?: string; only?: string; _j?: boolean; _je?: boolean; hint?: boolean; ss?: Sense[] };
type Add = { cards: Card[]; je: { id: string; imp: string; q?: string; hint?: boolean }[] };
type Deck = { key: string; name: string; kind: string; cards: Card[] };
type Fns = {
  jukuDecks: (old: { key: string; cards: Card[] }[], add: Add, now: Record<string, Partial<Card>>, sense?: Record<string, Sense[]>) => Deck[];
  npKey: (k: string) => string;
  qShort: (c: Partial<Card>) => string;
  isJukuKey: (k: string) => boolean;
  face: (c: Card) => { front: string; ask: string };
  SEC_ORDER: string[];
};
const page = await runPage<Fns>('wabun', { names: ['jukuDecks', 'npKey', 'qShort', 'isJukuKey', 'SEC_ORDER', 'face'] });
const { jukuDecks, npKey, qShort, isJukuKey, SEC_ORDER, face } = page.fns;
afterAll(closeCards);

const add = JSON.parse(readFileSync('public/wabun/juku-add.json', 'utf8')) as Add;
const c = (id: string, imp: string, more: Partial<Card> = {}): Card => ({ id, sec: '句動詞', imp, h: id, m: 'm', e: '{e}', j: '{j}', ...more });

describe('英熟語のデッキ（和訳表現・英訳表現）', () => {
  it('前からのカード全部と足したカードを和訳表現に、選んだカードだけを英訳表現に入れ、重要度の順に並べる', () => {
    const old = [
      { key: 'v', cards: [c('b1', 'B'), c('a1', 'A')] },
      { key: 'p', cards: [c('c1', 'C'), c('b1', 'B')] },
      { key: 's', cards: [c('a2', 'A')] },
    ];
    const [ej, je] = jukuDecks(old, {
      cards: [c('ad_x', 'A'), c('en_y', 'B', { only: 'je' })],
      je: [{ id: 'c1', imp: 'A', q: '10回' }, { id: 'nai', imp: 'A' }, { id: 'en_y', imp: 'B' }, { id: 'ad_x', imp: 'A' }],
    }, {});
    expect([ej.key, ej.name, je.key, je.name]).toEqual(['v', '和訳表現', 'v_je', '英訳表現']);
    expect(ej.cards.map((x) => x.id)).toEqual(['a1', 'a2', 'ad_x', 'b1', 'c1']);
    expect(je.cards.map((x) => x.id)).toEqual(['c1', 'ad_x', 'en_y']);
    expect(ej.cards.every((x) => x._j && !x._je)).toBe(true);
    expect(je.cards.every((x) => x._j && x._je)).toBe(true);
    // 重要度と出題は英訳表現のほうだけ変わる
    expect(je.cards[0]).toMatchObject({ imp: 'A', q: '10回' });
    expect(ej.cards[4]).toMatchObject({ id: 'c1', imp: 'C' });
  });

  it('前からのカードの区分・重要度・回数は、今のもの（juku-old.json）に置きかえてから並べる', () => {
    const [ej, je] = jukuDecks([{ key: 'v', cards: [c('x1', 'A', { n: '前のポイント' }), c('x2', 'C', { n: 'そのまま' })] }], { cards: [], je: [{ id: 'x2', imp: 'B', q: '和文英訳6回' }] }, {
      x1: { sec: '比較', imp: 'C', q: '1回', n: '今のポイント' },
      x2: { sec: '時・頻度', imp: 'A', q: '30回' },
    });
    expect(ej.cards.map((x) => [x.id, x.sec, x.imp, x.q, x.n])).toEqual([
      ['x2', '時・頻度', 'A', '30回', 'そのまま'],
      ['x1', '比較', 'C', '1回', '今のポイント'],
    ]);
    // 英訳表現は、区分だけ今のもので、重要度と回数は和文英訳のもの
    expect(je.cards[0]).toMatchObject({ id: 'x2', sec: '時・頻度', imp: 'B', q: '和文英訳6回' });
  });

  it('意味ごとの例文は、和訳表現のカードだけに付ける。例文を書いていない意味は、カードの今の例文と訳', () => {
    const [ej, je] = jukuDecks([{ key: 'v', cards: [c('x1', 'A', { e: '{old}', j: '{今の訳}' }), c('x2', 'A')] }], { cards: [], je: [{ id: 'x1', imp: 'A' }] }, {}, {
      x1: [{ m: '意味1', e: '{new}', j: '{新しい訳}' }, { m: '意味2' }],
    });
    expect(ej.cards[0].ss).toEqual([{ m: '意味1', e: '{new}', j: '{新しい訳}' }, { m: '意味2', e: '{old}', j: '{今の訳}' }]);
    expect(ej.cards[0]).toMatchObject({ id: 'x1', e: '{old}', j: '{今の訳}' });
    expect(ej.cards[1].ss).toBeUndefined();
    expect(je.cards[0].ss).toBeUndefined();
  });

  it('英訳表現の空所は1語に（ ）1つで、幅は文字数によらず同じ。似た意味で語数も同じカードがある（hint）ときだけ頭文字を出し、和訳表現には付かない', () => {
    const e = 'It was canceled {because of} rain.';
    const [ej, je] = jukuDecks([], { cards: [c('x1', 'A', { e }), c('x2', 'A', { e })], je: [{ id: 'x1', imp: 'A' }, { id: 'x2', imp: 'A', hint: true }] }, {});
    const sp = (n: number) => '\u00a0'.repeat(n);
    const [plain, hint] = je.cards.map((x) => face(x));
    expect(plain.front).toContain(`>(${sp(6)}) (${sp(6)})<`);
    expect(plain.ask).not.toContain('頭文字');
    expect(hint.front).toContain(`>(b${sp(5)}) (o${sp(5)})<`);
    expect(hint.ask).toContain('頭文字');
    expect(ej.cards.some((x) => x.hint)).toBe(false);
  });

  it('上限は、前のデッキの英→日・日→英の設定を引き継ぐ', () => {
    expect([npKey('v'), npKey('v_je'), npKey('tp'), npKey('todai')]).toEqual(['v:ej', 'v:je', 'tp:ej', 'todai']);
  });

  it('形式は「標準」だけ（前の英→日・日→英の切りかえはない）。重要度は、区分・定着度と同じ「すべて ▾」のボタンで選び、区分の行はすべてのまま', () => {
    page.st.deckKey = 'v';
    page.screen.restart();
    const row = (label: string) => [...document.querySelectorAll('#filters .flab')].find((x) => x.textContent === label)?.nextElementSibling?.textContent;
    expect(row('形式')).toBe('標準');
    for (const x of ['区分', '重要度', '定着度']) expect(row(x), x).toContain('すべて');
  });

  it('出た回数は、8大学（和訳表現）か和文英訳（英訳表現）の回数を短く書く', () => {
    expect(qShort({ q: '8大学の過去問251回分のうち50回（東大は32回分のうち12回）' })).toBe('8大学で50回');
    expect(qShort({ q: '和文英訳の過去問185回分のうち37回', _je: true })).toBe('和文英訳で37回');
    expect(qShort({ q: '8大学の過去問251回分には出ていない' })).toBe('');
    expect(qShort({})).toBe('');
  });
});

describe('juku-add.json', () => {
  it('id は記録のキーの形で、重なりがない', () => {
    expect(new Set(add.cards.map((x) => x.id)).size).toBe(add.cards.length);
    expect(new Set(add.je.map((x) => x.id)).size).toBe(add.je.length);
    for (const x of add.cards) expect(isJukuKey(x.id) && isJukuKey(x.id + '~r1>je'), x.id).toBe(true);
  });

  it('カードの中身がそろっていて、例文と訳に色のつく部分がある', () => {
    for (const x of add.cards) {
      expect(SEC_ORDER, x.id).toContain(x.sec);
      expect(['A', 'B', 'C'], x.id).toContain(x.imp);
      expect(x.h && x.m, x.id).toBeTruthy();
      for (const s of [x.e, x.j]) {
        expect(s, x.id).toMatch(/\{[^{}]+\}/);
        expect(s.replace(/\{[^{}]+\}/g, ''), x.id).not.toMatch(/[{}]/);
      }
      expect(x.e, x.id).not.toMatch(/[ぁ-ん一-龠]/);
    }
  });

  it('英訳表現だけのカードは、英訳表現の一覧に必ず入っている', () => {
    const je = new Set(add.je.map((x) => x.id));
    for (const x of add.cards) if (x.only === 'je') expect(je.has(x.id), x.id).toBe(true);
    for (const x of add.je) expect(['A', 'B', 'C'], x.id).toContain(x.imp);
  });
});

describe('juku-old.json（data.bin の中のカードの、今の区分・重要度・回数）', () => {
  const now = JSON.parse(readFileSync('public/wabun/juku-old.json', 'utf8')) as Record<string, { sec: string; imp: string; q: string; n?: string }>;

  it('805枚ぶんあり、足したカードと id が重ならない。区分・重要度・回数がそろっている', () => {
    expect(Object.keys(now)).toHaveLength(805);
    for (const x of add.cards) expect(now[x.id], x.id).toBeUndefined();
    for (const [id, x] of Object.entries(now)) {
      expect(SEC_ORDER, id).toContain(x.sec);
      expect(['A', 'B', 'C'], id).toContain(x.imp);
      expect(x.q, id).toMatch(/^8大学の過去問251回分(のうち\d+回(（東大は32回分のうち\d+回）)?|には出ていない)$/);
      expect(Object.keys(x).filter((k) => !['sec', 'imp', 'q', 'n'].includes(k)), id).toEqual([]);
    }
  });

  it('英訳表現の id は、前からのカードか足したカードのどちらかにある', () => {
    const ids = new Set([...Object.keys(now), ...add.cards.map((x) => x.id)]);
    for (const x of add.je) expect(ids.has(x.id), x.id).toBe(true);
  });

  it('重要度の決め方は、前からのカードと足したカードで同じ（東大3回か8大学20回で A、8大学5回か東大1回で B 以上）', () => {
    const all = [...Object.entries(now), ...add.cards.filter((x) => !x.only).map((x) => [x.id, x] as const)];
    for (const [id, x] of all) {
      if (x.sec === '取り違え注意' || !x.q) continue;
      const n = Number(/うち(\d+)回/.exec(x.q)?.[1] ?? 0);
      const t = Number(/32回分のうち(\d+)回/.exec(x.q)?.[1] ?? 0);
      if (t >= 3 || n >= 20) expect(x.imp, id).toBe('A');
      else if (t >= 1 || n >= 5) expect(x.imp, id).toBe('B');
      else expect(['B', 'C'], id).toContain(x.imp);
    }
  });
});

describe('juku-sense.json（和訳表現の、意味ごとの例文）', () => {
  const sense = JSON.parse(readFileSync('public/wabun/juku-sense.json', 'utf8')) as Record<string, Sense[]>;
  const now = JSON.parse(readFileSync('public/wabun/juku-old.json', 'utf8')) as Record<string, unknown>;

  it('id は和訳表現のカードにある。意味は2つ以上で、今の例文を使う意味はちょうど1つ', () => {
    const ids = new Set([...Object.keys(now), ...add.cards.filter((x) => x.only !== 'je').map((x) => x.id)]);
    for (const [id, ss] of Object.entries(sense)) {
      expect(ids.has(id), id).toBe(true);
      expect(ss.length, id).toBeGreaterThanOrEqual(2);
      expect(ss.filter((x) => !x.e && !x.j).length, id).toBe(1);
      expect(new Set(ss.map((x) => x.m)).size, id).toBe(ss.length);
    }
  });

  it('例文と訳がそろっていて、色のつく部分がある', () => {
    for (const [id, ss] of Object.entries(sense)) {
      for (const x of ss) {
        expect(Object.keys(x).filter((k) => !['m', 'e', 'j'].includes(k)), id).toEqual([]);
        expect(x.m, id).toBeTruthy();
        expect(!!x.e, id).toBe(!!x.j);
        if (!x.e || !x.j) continue;
        for (const s of [x.e, x.j]) {
          expect(s, id).toMatch(/\{[^{}]+\}/);
          expect(s.replace(/\{[^{}]+\}/g, ''), id).not.toMatch(/[{}]/);
        }
        expect(x.e, id).not.toMatch(/[ぁ-ん一-龠]/);
      }
    }
  });
});
