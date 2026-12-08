import { describe, expect, it } from 'vitest';
import { CHEM_CONSTS } from '../src/kakoset/consts';
import { SUHYO_KEYS, suhyoTables } from '../src/kakoset/suhyo';
import { refKind } from '../src/kakoset/RefPanel';
import { inline } from '../src/kakoset/format';

describe('原子量・定数（東大化学）', () => {
  const ids = Object.keys(CHEM_CONSTS);
  it('東大化学 1995〜2026 の大問だけで、値のない大問は入れない', () => {
    expect(ids.length).toBe(88);
    for (const id of ids) {
      expect(id).toMatch(/^todaichem-(199[5-9]|20[0-2]\d)-[1-3]$/);
      expect(CHEM_CONSTS[id].length).toBeGreaterThan(0);
      for (const g of CHEM_CONSTS[id]) expect((g.aw?.length ?? 0) + (g.v?.length ?? 0)).toBeGreaterThan(0);
    }
  });
  it('原子量は元素記号と数', () => {
    for (const id of ids)
      for (const g of CHEM_CONSTS[id])
        for (const [e, v] of g.aw ?? []) {
          expect(e).toMatch(/^[A-Z][a-z]?$/);
          expect(v).toMatch(/^\d+(\.\d+)?$/);
        }
  });
  it('問題文と同じ値（いくつかを冊子の値で確かめる）', () => {
    expect(CHEM_CONSTS['todaichem-2015-2'][0].aw).toEqual([
      ['H', '1.0'],
      ['C', '12.0'],
      ['O', '16.0'],
      ['Cu', '63.5'],
      ['Br', '79.9'],
      ['I', '127'],
    ]);
    expect(CHEM_CONSTS['todaichem-2026-1'][0].aw).toEqual([
      ['H', '1.0'],
      ['C', '12'],
      ['O', '16'],
    ]);
    expect(CHEM_CONSTS['todaichem-2004-2'].map((g) => g.h)).toEqual(['問オ', 'Ⅱ']);
  });
  it('そのほかの値は、数式も文字もそのまま描ける', () => {
    for (const id of ids)
      for (const g of CHEM_CONSTS[id])
        for (const line of g.v ?? []) {
          const html = inline(line);
          expect(html).not.toContain('katex-error');
          expect(html).not.toContain('\\(');
        }
  });
});

describe('数表', () => {
  const cell = (k: (typeof SUHYO_KEYS)[number], row: string, col: number) => {
    for (const t of suhyoTables(k)) {
      const r = t.rows.find((x) => x[0] === row);
      if (r) return r[col];
    }
    return undefined;
  };
  it('冊子と同じ値', () => {
    expect(cell('norm', '1.9', 7)).toBe('0.4750'); // z₀ = 1.96
    expect(cell('norm', '3.5', 1)).toBe('0.4998');
    expect(cell('sankaku', '89°', 3)).toBe('57.2900');
    expect(cell('sankaku', '90°', 3)).toBe('―');
    expect(cell('sankaku', '30°', 1)).toBe('0.5000');
    expect(cell('log', '1.3', 3)).toBe('0.1206'); // log 1.32
    expect(cell('heiho', '50', 1)).toBe('7.0711');
  });
  it('表の形', () => {
    expect(suhyoTables('norm')[0].rows).toHaveLength(36);
    expect(suhyoTables('sankaku').flatMap((t) => t.rows)).toHaveLength(91);
    expect(suhyoTables('log').flatMap((t) => t.rows)).toHaveLength(90);
    expect(suhyoTables('heiho').flatMap((t) => t.rows)).toHaveLength(50);
    for (const k of SUHYO_KEYS) for (const t of suhyoTables(k)) for (const r of t.rows) expect(r).toHaveLength(t.head.length);
  });
});

describe('どの問題にどの表を出すか', () => {
  it('東大化学で値のある大問は原子量、数学は数表、ほかは無し', () => {
    expect(refKind({ id: 'todaichem-2015-2', s: '化学' })).toBe('aw');
    expect(refKind({ id: 'todaichem-2026-3', s: '化学' })).toBe(null);
    expect(refKind({ id: 'kyodaichem-2015-1', s: '化学' })).toBe(null);
    expect(refKind({ id: 'todaimath-2020-1', s: '数学' })).toBe('nt');
    expect(refKind({ id: 'todaiphys-2020-1', s: '物理' })).toBe(null);
  });
});
