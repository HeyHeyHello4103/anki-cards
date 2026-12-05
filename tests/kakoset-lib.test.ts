import { describe, expect, it } from 'vitest';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { buildSim, daiNumber, isTarget, parseEntry, univOf } from '../tools/kakoset-lib.mjs';

// 過去問セットの一覧を羅針盤のデータから作る道具（tools/kakoset-lib.mjs。docs/KAKOSET.md）
describe('過去問セット：羅針盤の題名を読む', () => {
  it('大学は「内容」から（〜過去問を除く）', () => {
    expect(univOf('東大過去問')).toBe('東大');
    expect(univOf('東工大過去問')).toBe('東工大');
    expect(univOf('共通テスト過去問（地理B）')).toBe('共通テスト');
  });
  it('共通テストは入れない（共通テスト過去問演習のサイトにある）', () => {
    expect(isTarget({ content: '共通テスト過去問（地理総合，地理探究）' })).toBe(false);
    expect(isTarget({ content: '京大過去問' })).toBe(true);
    expect(isTarget({ content: '' })).toBe(false);
  });
  it('大問の番号：第N問・〔N〕・問題Ⅱ・〔Ⅳ〕・全角数字', () => {
    expect(daiNumber('第2問')).toBe(2);
    expect(daiNumber('〔3〕')).toBe(3);
    expect(daiNumber('問題Ⅱ')).toBe(2);
    expect(daiNumber('〔Ⅳ〕')).toBe(4);
    expect(daiNumber('第１２問')).toBe(12);
    expect(daiNumber('問')).toBe(0);
  });
  it('今の羅針盤の題名の形はどれも読める', () => {
    const cases: [string, string, string, number, number, string][] = [
      ['todai-2019-2', '東大過去問', '東大 2019 第2問　漏れのある誘電体素子の積層と交流ブリッジ', 2019, 2, '第2問'],
      ['kyodaichem-2007-1', '京大過去問', '京大 2007 問題Ⅰ　アルミニウムの製錬と \\(\\ce{Al2O3}\\) の結晶構造', 2007, 1, '問題Ⅰ'],
      ['handaichem-2007-3', '阪大過去問', '阪大 2007 〔3〕　ベンゼン環とシス-トランス異性', 2007, 3, '〔3〕'],
      ['nagoyachem-2010-4', '名大過去問', '名大 2010 〔Ⅳ〕　高分子', 2010, 4, '〔Ⅳ〕'],
      ['titech-2025-2', '東工大過去問', '東京科学大 2025 第2問　コンデンサー', 2025, 2, '第2問'],
    ];
    for (const [id, content, title, y, n, lab] of cases) {
      const e = parseEntry({ id, content, title, subject: '物理' });
      expect(e).toMatchObject({ id, y, n, lab, s: '物理', u: content.replace('過去問', '') });
      expect(e.t.length).toBeGreaterThan(0);
    }
  });
  it('形が違えば止める（新しい大学を足したときに気づけるように）', () => {
    const base = { id: 'x-2020-1', content: '某大過去問', subject: '化学' };
    expect(() => parseEntry({ ...base, title: '某大 第1問　年度なし' })).toThrow();
    expect(() => parseEntry({ ...base, title: '某大 2020 大問　番号なし' })).toThrow();
    expect(() => parseEntry({ ...base, id: 'bad id', title: '某大 2020 第1問　x' })).toThrow();
    expect(() => parseEntry({ ...base, subject: '', title: '某大 2020 第1問　x' })).toThrow();
  });
});

describe('過去問セット：類題（AI なし・言葉の重なり）', () => {
  const doc = (id: string, u: string, s: string, an: boolean, text: string) => ({ e: { id, u, s }, an, text });
  const docs = [
    doc('a', '東大', '物理', true, 'コンデンサー 誘電体 交流 ブリッジ'),
    doc('b', '京大', '物理', true, 'コンデンサー 誘電体 交流 過渡'),
    doc('c', '阪大', '物理', true, '単振動 ばね 摩擦'),
    doc('d', '東北大', '物理', false, 'コンデンサー 誘電体 交流 ブリッジ'),
    doc('e', '京大', '化学', true, 'コンデンサー 誘電体 交流 ブリッジ'),
    doc('f', '阪大', '物理', true, '波動 ドップラー 音源'),
  ];
  const sim = buildSim(docs);
  it('東大・京大の物理・化学だけに類題を付ける', () => {
    expect(Object.keys(sim).sort()).toEqual(['a', 'b', 'e']);
  });
  it('同じ科目で、分析のある問題から、近い順に（自分は入れない）', () => {
    const ids = sim.a.map((x: [string, number]) => x[0]);
    expect(ids[0]).toBe('b');
    expect(ids).not.toContain('a');
    expect(ids).not.toContain('d'); // 分析なし
    expect(ids).not.toContain('e'); // 化学
    expect(sim.e).toEqual([]); // 化学で分析のある問題はほかにない
  });
});
