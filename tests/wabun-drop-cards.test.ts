// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { at, closeCards, rec } from './cards/harness';
import { SAMPLE, runPage } from './cards/page';

// 東大過去問から、ふつうの和文英訳でないカード（1979 第2問 C の空所補充）を外す（本人の希望・2026-12-29。docs/WABUN.md）
type Card = { id: string; no?: number; sec?: string };
type Deck = { key: string; cards: Card[] };
type Fns = { DROP_CARDS: Set<string>; dropCards: (d: Deck) => void };
const { DROP_CARDS, dropCards } = (await runPage<Fns>('wabun', { names: ['DROP_CARDS', 'dropCards'] })).fns;
afterAll(closeCards);

const secOf = (i: number, n: number) => `${i - (i % 10) + 1}〜${Math.min(i - (i % 10) + 10, n)}`;
const numbered = (ids: string[]): Card[] => ids.map((id, i) => ({ id, no: i + 1, sec: secOf(i, ids.length) }));
const Y79 = ['A', 'B(a)', 'B(b)', 'C(a)', 'C(b)'].map((q) => `東大 1979 第2問 ${q}`);
const todai = [...Array.from({ length: 17 }, (_, i) => `前 ${i + 1}`), ...Y79, ...Array.from({ length: 23 }, (_, i) => `後 ${i + 1}`)];

describe('出さないカード（DROP_CARDS）', () => {
  it('外すのは空所補充の2枚だけで、ほかの1979年度は残す', () => {
    const d: Deck = { key: 'todai', cards: numbered(todai) };
    dropCards(d);
    expect([...DROP_CARDS]).toEqual(Y79.slice(3));
    expect(d.cards.map((c) => c.id)).toEqual(todai.filter((id) => !DROP_CARDS.has(id)));
    expect(d.cards.filter((c) => c.id.includes('1979')).map((c) => c.id)).toEqual(Y79.slice(0, 3));
  });

  it('通し番号と10枚ずつの区分は、外した分を詰める', () => {
    const d: Deck = { key: 'todai', cards: numbered(todai) };
    dropCards(d);
    expect(d.cards.map((c) => c.no)).toEqual(Array.from({ length: 43 }, (_, i) => i + 1));
    expect([...new Set(d.cards.map((c) => c.sec))]).toEqual(['1〜10', '11〜20', '21〜30', '31〜40', '41〜43']);
    expect(d.cards.find((c) => c.id === '後 1')).toEqual({ id: '後 1', no: 21, sec: '21〜30' });
  });

  it('外すカードのないデッキには触らない', () => {
    const cards: Card[] = [{ id: '鉄緑 1〜4 No.1', sec: '1〜4' }, { id: '鉄緑 1〜4 No.2', sec: '1〜4' }];
    const d: Deck = { key: 'tetsu', cards };
    dropCards(d);
    expect(d.cards).toBe(cards);
    expect(cards).toEqual([{ id: '鉄緑 1〜4 No.1', sec: '1〜4' }, { id: '鉄緑 1〜4 No.2', sec: '1〜4' }]);
  });

  it('ページを開くと、外したあとの枚数・番号で出る。学習記録は残る', async () => {
    closeCards();
    const cards = numbered(todai).map((c) => ({ ...c, jp: '和文', model: 'English' })), srs = { [Y79[3]]: rec({ due: at(12, 30, 4) }) };
    const page = await runPage('wabun', { data: { decks: [{ key: 'todai', name: '東大過去問', cards }], cz: SAMPLE.wabun.cz as never }, srs });
    expect(page.decks.cardsOf('todai').map((c) => [c.id, c.no])).toEqual(todai.filter((id) => !DROP_CARDS.has(id)).map((id, i) => [id, i + 1]));
    expect(page.text$('#prog')).toContain('43');
    expect(page.SRS).toEqual(srs);
  });
});
