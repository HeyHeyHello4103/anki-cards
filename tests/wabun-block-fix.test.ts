// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { at, closeCards, rec } from './cards/harness';
import { runPage } from './cards/page';

// 自由英作文のブロックの7文を、理由と説明がかみ合う文に直す（本人の希望・2026-12-30。docs/WABUN.md）
type Card = { id: string; jp: string; model: string; cz?: string };
type Fns = { BLOCK_FIX: Record<string, [string, string]>; blank: (s: string) => string };
afterAll(closeCards);

const IDS = ['①環境 説明B', '②健康 説明B', '③経験 説明A', '③知識 理由B', '④絆 説明B', '⑤自分で考える 説明B', '⑤公平 説明B'];
const NEW = [
  'When forests and oceans are damaged, our own food and health are at risk.',
  'Constant worry drains our energy and makes it hard to enjoy anything.',
  'What we see and do firsthand leaves a deeper impression than any book or screen.',
  'Access to knowledge widens our choices and helps us understand the world.',
  'Knowing that someone cares about us makes even an ordinary day feel special.',
  'If everyone expressed the same opinions, no new ideas would ever be born.',
  'No one should lose a chance because of something they cannot control.',
];
const KEEP: Card = { id: '①時間 理由A', jp: '時間を賢く使えば、本当に大切なことに集中できる', model: 'Using our time wisely lets us focus on what really matters.' };

describe('自由英作文のブロックの直し（BLOCK_FIX）', () => {
  it('前の英文のカードだけ、和文・英文・穴埋めを直す。id と記録、ほかのカード・ほかのデッキはそのまま', async () => {
    const first = await runPage<Fns>('wabun', { names: ['BLOCK_FIX'] });
    const olds = Object.keys(first.fns.BLOCK_FIX);
    expect(olds).toHaveLength(7);
    closeCards();
    const old = (): Card[] => olds.map((model, i) => ({ id: IDS[i], jp: '前の和文', model }));
    const srs = { [IDS[0]]: rec({ due: at(12, 30, 4) }), [IDS[1] + '~cz']: rec({ due: at(12, 30, 4) }) };
    const page = await runPage<Fns>('wabun', { names: ['blank'], srs, data: {
      decks: [{ key: 'block2a', name: '自由英作文', cards: [KEEP, ...old()] }, { key: 'tetsu', name: '鉄緑', cards: old().map((c) => ({ ...c, id: '鉄緑 ' + c.id })) }] as never,
      cz: { [KEEP.id]: '{Using our time wisely} lets us focus.', [IDS[0]]: '{前の穴埋め}' } as never,
    } });
    const cards = (page.decks.cardsOf('block2a') as unknown as Card[]).filter((c) => !/^(型|締めの型)/.test(c.id));   // 先頭に入る型と締めの型のカード（tests/wabun-kata.test.ts）は除く
    expect(cards.map((c) => c.id)).toEqual([KEEP.id, ...IDS]);
    expect(cards.slice(1).map((c) => c.model)).toEqual(NEW);
    expect(cards[0]).toMatchObject({ ...KEEP, cz: '{Using our time wisely} lets us focus.' });
    for (const c of cards.slice(1)) {
      expect(c.jp).not.toBe('前の和文');
      expect(c.cz?.replace(/[{}]/g, '')).toBe(c.model);   // 穴埋めと全文が同じ文
      expect((c.cz?.match(/\{[^{}]+\}/g) ?? []).length).toBeGreaterThan(1);
      expect(page.fns.blank(c.cz ?? '')).toContain('_');
    }
    expect((page.decks.cardsOf('tetsu') as unknown as Card[]).map((c) => c.model)).toEqual(olds);
    expect(page.SRS).toEqual(srs);
  });
});
