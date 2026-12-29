import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 東大過去問から、ふつうの和文英訳でないカード（1979 第2問 C の空所補充）を外す（本人の希望・2026-12-29。docs/WABUN.md）
const page = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('ページの中に見つかりません: ' + re);
  return m[0];
};
type Card = { id: string; no?: number; sec?: string };
type Deck = { key: string; cards: Card[] };
const { DROP_CARDS, dropCards } = new Function(
  pick(/const DROP_CARDS = [^\n]*/) + '\n' + pick(/function dropCards\(d\)\{[\s\S]*?\n\}/) + '\nreturn { DROP_CARDS, dropCards };',
)() as { DROP_CARDS: Set<string>; dropCards: (d: Deck) => void };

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

  it('デッキを読み込んだすぐあと、穴埋めや枚数を数える前に外す', () => {
    const at = page.indexOf('DECKS.forEach(dropCards);');
    expect(at).toBeGreaterThan(page.indexOf('const DECKS = WABUN.decks;'));
    expect(at).toBeLessThan(page.indexOf('const CZ = WABUN.cz;'));
  });
});
