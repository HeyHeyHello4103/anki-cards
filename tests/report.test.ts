import { describe, expect, it } from 'vitest';
import type { Item, KSet } from '../src/kakoset/logic';
import { buildHomeReport, summarizeSet, yearRange } from '../src/lib/report';

const item = (y: number, n: number): Item => ({ id: `todaiphys-${y}-${n}`, u: '東大', s: '物理', y, n, lab: `第${n}問`, t: '', an: true, sol: true, b: null });
const items = [2019, 2020, 2021].flatMap((y) => [1, 2, 3].map((n) => item(y, n)));
const byId = new Map(items.map((it) => [it.id, it]));
const set: KSet = {
  id: 's1', name: '東大 物理 2019–2021', full: 20,
  cond: { u: ['東大'], s: '物理', y0: 2019, y1: 2021, n: [], kw: '' },
  ids: items.map((it) => it.id), skip: [],
  rec: {
    'todaiphys-2021-1': [{ p: 6, d: '2026-12-01', t: null, m: '' }, { p: 16, d: '2026-12-05', t: null, m: '' }],
    'todaiphys-2021-2': [{ p: 7, d: '2026-12-02', t: null, m: '' }],
    'todaiphys-2019-3': [{ p: 12, d: '2026-12-03', t: null, m: '' }],
  },
  redo: ['todaiphys-2021-2'], createdAt: 0, updatedAt: 0,
};
const cards = { streak: 3, allAnswers: 1200, days30: 10, n30: 400, again30: 56, rows: [{ name: '化学', total: 100, learning: 30, mature: 20 }], weak: [{ name: '化学 › 有機', cards: 7 }] };

describe('AIに渡す学習記録（勉強ホーム）', () => {
  it('年の並び', () => {
    expect(yearRange([2019, 2021, 2020, 2023])).toBe('2019〜2021、2023年');
  });

  it('過去問セットのまとめ（最新の点数で数える）', () => {
    const s = summarizeSet(set, byId);
    expect(s.done).toBe(3);
    expect(s.total).toBe(9);
    expect(s.got).toBe(16 + 7 + 12);
    expect(s.years).toEqual([2019, 2021]);
    expect(s.redo).toBe(1);
    expect(s.low).toEqual([{ lab: '東大 2021 第2問', r: 0.35 }]);
    expect(s.last).toBe('2026-12-05');
  });

  it('文章', () => {
    const t = buildHomeReport({ date: '2026-12-09', cards, sets: [set], byId });
    expect(t).toContain('# 学習記録（勉強ホーム）2026-12-09 時点');
    expect(t).toContain('直近30日：10日学習、回答 400回（そのうち「できなかった」 14%）');
    expect(t).toContain('| 化学 | 100 | 20 | 30 | 50 | 20% |');
    expect(t).toContain('化学 › 有機（7枚）');
    // 35点 / (3題×20点) = 58%
    expect(t).toContain('| 東大 物理 2019–2021（大問1つ20点満点） | 3 / 9 | 2年分 / 3年分（2019、2021年） | 58% | 1 | 2026-12-05 |');
    expect(t).toContain('- 東大 物理 2019–2021：東大 2021 第2問（35%）');
  });

  it('一覧が読めなくても数は書く・セットがなければそう書く', () => {
    const s = summarizeSet(set, new Map());
    expect(s.done).toBe(3);
    expect(s.years).toEqual([]);
    expect(buildHomeReport({ date: '2026-12-09', cards, sets: [], byId })).toContain('まだセットがありません');
  });
});
