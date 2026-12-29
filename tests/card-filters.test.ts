import { describe, expect, it } from 'vitest';
import { FORM_NAMES, rowItems, type PickRow } from '../src/lib/cardFilters';

type C = { sec?: string; imp?: string };
const row = (cards: C[], over: Partial<PickRow<C>> = {}): PickRow<C> => ({ cards, of: (c) => c.sec, values: [], onPick: () => {}, ...over });

describe('絞り込みの行（4ページ共通。2026-12-29）', () => {
  it('ないものは「すべて」だけ、形式は「標準」と「穴埋め」', () => {
    expect(rowItems(null)).toEqual([{ label: 'すべて', count: 0, value: '' }]);
    expect(FORM_NAMES).toEqual({ std: '標準', cz: '穴埋め' });
  });

  it('出てくる順に、枚数を数えて並べる', () => {
    expect(rowItems(row([{ sec: 'い' }, { sec: 'あ' }, { sec: 'い' }]))).toEqual([
      { label: 'すべて', count: 3, value: '' },
      { label: 'い', count: 2, value: 'い' },
      { label: 'あ', count: 1, value: 'あ' },
    ]);
  });

  it('区分が1つだけ・区分のないデッキは、選んでも変わらないので「すべて」だけ', () => {
    expect(rowItems(row([{ sec: 'あ' }, { sec: 'あ' }]))).toHaveLength(1);
    expect(rowItems(row([{}, {}]))).toHaveLength(1);
    // 区分のないカードが混ざっていれば、選ぶと変わるので出す
    expect(rowItems(row([{ sec: 'あ' }, {}])).map((x) => x.label)).toEqual(['すべて', 'あ']);
  });

  it('選べるものを決めてある行（重要度・定着度）は、0枚でも全部出す', () => {
    const items = [['A', 'A よく使う'], ['B', 'B ときどき']] as const;
    expect(rowItems(row([{ imp: 'A' }], { of: (c) => c.imp, items }))).toEqual([
      { label: 'すべて', count: 1, value: '' },
      { label: 'A よく使う', count: 1, value: 'A' },
      { label: 'B ときどき', count: 0, value: 'B' },
    ]);
  });
});
