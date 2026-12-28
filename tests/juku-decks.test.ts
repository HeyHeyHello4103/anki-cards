import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 英熟語を「和訳表現」（英→日）と「英訳表現」（日→英）の2つのデッキにする（本人の希望・2026-12-28。docs/WABUN.md）
const page = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('ページの中に見つかりません: ' + re);
  return m[0];
};
type Card = { id: string; sec: string; imp: string; h: string; m: string; e: string; j: string; n?: string; q?: string; only?: string; _j?: boolean; _je?: boolean };
type Add = { cards: Card[]; je: { id: string; imp: string; q?: string }[] };
type Deck = { key: string; name: string; kind: string; cards: Card[] };
const { jukuDecks, npKey } = new Function(
  'isJ',
  'isT',
  pick(/const JUKU_EJ = [^\n]*/) + '\n' + pick(/const npKey = [^\n]*/) + '\n' + pick(/function jukuDecks\(old, add\)\{[\s\S]*?\n\}/) + '\nreturn { jukuDecks, npKey };',
)(
  (k: string) => k === 'v' || k === 'v_je',
  (k: string) => k === 'tep',
) as { jukuDecks: (old: { key: string; cards: Card[] }[], add: Add) => Deck[]; npKey: (k: string) => string };

const add = JSON.parse(readFileSync(new URL('../public/wabun/juku-add.json', import.meta.url), 'utf8')) as Add;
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
    });
    expect([ej.key, ej.name, je.key, je.name]).toEqual(['v', '和訳表現', 'v_je', '英訳表現']);
    expect(ej.cards.map((x) => x.id)).toEqual(['a1', 'a2', 'ad_x', 'b1', 'c1']);
    expect(je.cards.map((x) => x.id)).toEqual(['c1', 'ad_x', 'en_y']);
    expect(ej.cards.every((x) => x._j && !x._je)).toBe(true);
    expect(je.cards.every((x) => x._j && x._je)).toBe(true);
    // 重要度と出題は英訳表現のほうだけ変わる
    expect(je.cards[0]).toMatchObject({ imp: 'A', q: '10回' });
    expect(ej.cards[4]).toMatchObject({ id: 'c1', imp: 'C' });
  });

  it('上限は、前のデッキの英→日・日→英の設定を引き継ぐ', () => {
    expect([npKey('v'), npKey('v_je'), npKey('tep'), npKey('todai')]).toEqual(['v:ej', 'v:je', 'tep:ej', 'todai']);
  });

  it('画面に形式の切りかえはない', () => {
    expect(page).not.toContain('英→日（意味）');
    expect(page).not.toContain('wabun-cards-dir');
  });
});

describe('juku-add.json', () => {
  it('id は記録のキーの形で、重なりがない', () => {
    const isKey = new Function(pick(/const isJukuKey = [^\n]*/) + '\nreturn isJukuKey;')() as (k: string) => boolean;
    expect(new Set(add.cards.map((x) => x.id)).size).toBe(add.cards.length);
    expect(new Set(add.je.map((x) => x.id)).size).toBe(add.je.length);
    for (const x of add.cards) expect(isKey(x.id) && isKey(x.id + '~r1>je'), x.id).toBe(true);
  });

  it('カードの中身がそろっていて、例文と訳に色のつく部分がある', () => {
    const secs = new Function(pick(/const SEC_ORDER = \[[\s\S]*?\];/) + '\nreturn SEC_ORDER;')() as string[];
    for (const x of add.cards) {
      expect(secs, x.id).toContain(x.sec);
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
