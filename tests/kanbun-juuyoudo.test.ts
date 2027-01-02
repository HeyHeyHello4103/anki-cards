// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import type { Card } from '../src/cards/types';
import { closeCards } from './cards/harness';
import { runPage } from './cards/page';

// 精選漢文の重要語・語句の重要度（A・B・C。本人の希望・2027-01-02「これも重要度分けといてくれ」。docs/KOBUN330.md）
type Fns = { KB_IMP: { yA: string; yB: string; gB: string }; kanbunImp: (c: Partial<Card> & { _kb?: boolean; kind?: string }) => string };
const page = await runPage<Fns>('kobun330', { names: ['KB_IMP', 'kanbunImp'] });
const { KB_IMP, kanbunImp: impOf } = page.fns;
afterAll(closeCards);

describe('精選漢文：重要語・語句の重要度', () => {
  it('カードIDが書いてあり、重なっていない', () => {
    const [a, b, g] = [KB_IMP.yA, KB_IMP.yB, KB_IMP.gB].map((x) => x.split(' '));
    expect([a.length, b.length, g.length]).toEqual([115, 113, 82]);
    expect(new Set([...a, ...b]).size).toBe(228);
    expect(new Set(g).size).toBe(82);
    for (const x of [...a, ...b]) expect(x).toMatch(/^\d{2,3}(~[sg]\d)?$/);
    for (const x of g) expect(x).toMatch(/^(dk\d\d-\d|js\d{3})$/);
  });
  it('書いていない重要語・語句は C。複合語・重ねて読む語・和漢異義語は全部 A', () => {
    const y = (id: string) => impOf({ id: 'kb-y' + id, kind: 'y', _kb: true, sec: '基本・再読' }), g = (id: string, sec: string) => impOf({ id: 'kb-g-' + id, kind: 'g', _kb: true, sec });
    expect([y('05~g0'), y('23~s0'), y('01~s6')]).toEqual(['A', 'B', 'C']);   // 自ラ・未ダ〈ズ〉・以ヰル
    expect([g('fk17', '複合語'), g('jr01', '重ねて読む語'), g('wk19', '和漢異義語')]).toEqual(['A', 'A', 'A']);
    expect([g('dk31-4', '同訓異字'), g('dk10-1', '同訓異字'), g('js001', '漢文常識語'), g('js144', '漢文常識語')]).toEqual(['B', 'C', 'B', 'C']);   // 又・思・寡人・五経
  });
  it('句形・例文・基礎と古文には付けない', () => {
    for (const d of page.mod.page.decks()) for (const c of d.cards) expect(impOf(c) !== '', d.key + ' ' + c.id).toBe(d.key === 'kby' || d.key === 'kbg');
  });
  it('「重要度」の行で絞れる。記録のキーは変わらない', () => {
    const keys = page.decks.cardsOf('kbg').map((c) => page.mod.page.recKey(c));
    page.IMP.kbg = ['A'];
    expect(page.decks.pool('kbg')).toHaveLength(4);
    page.IMP.kbg = ['B', 'C'];
    expect(page.decks.pool('kbg')).toHaveLength(0);
    page.IMP.kbg = [];
    expect(page.decks.pool('kbg').map((c) => page.mod.page.recKey(c))).toEqual(keys);
    expect(keys).toEqual(page.decks.cardsOf('kbg').map((c) => c.id));
  });
});
