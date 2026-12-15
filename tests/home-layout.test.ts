import { describe, expect, it } from 'vitest';
import { EMPTY_LAYOUT, move, nameOf, newer, parseLayout, rename, reorderGroup, setHidden, shownPages, sortPages } from '../src/lib/homeLayout';
import { PAGES, portalGroups } from '../src/pages/Portal';

// 勉強ホームの入口の並びと名前（自分の画面だけ・アカウントに保存。src/lib/homeLayout.ts）
const pages = [
  { href: 'a', title: 'A', group: 1 },
  { href: 'b', title: 'B', group: 1 },
  { href: 'c', title: 'C', group: 2 },
  { href: 'd', title: 'D', group: 2 },
];

describe('勉強ホーム：並び', () => {
  it('保存した並びに並べ、並びにない入口はもとの並びのまま後ろに付ける', () => {
    expect(sortPages(pages, ['b', 'a']).map((p) => p.href)).toEqual(['b', 'a', 'c', 'd']);
    expect(sortPages(pages, ['d', 'nai', 'c']).map((p) => p.href)).toEqual(['d', 'c', 'a', 'b']);
    expect(sortPages(pages, []).map((p) => p.href)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('見出し1つの中だけ並べかえ、ほかの見出しの入口の位置は変えない', () => {
    expect(reorderGroup(['a', 'b', 'c', 'd'], ['d', 'c'])).toEqual(['a', 'b', 'd', 'c']);
    expect(reorderGroup(['a', 'c', 'b', 'd'], ['b', 'a'])).toEqual(['b', 'c', 'a', 'd']);
  });
  it('from 番目を to 番目へ動かす（範囲外は端に付ける・同じ位置なら変えない）', () => {
    expect(move(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(move(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(move(['a', 'b', 'c'], 1, 9)).toEqual(['a', 'c', 'b']);
    const same = ['a', 'b'];
    expect(move(same, 1, 1)).toBe(same);
  });
  it('並べかえたあとも、ホームの見出しの分け方と入口の数は変わらない', () => {
    const order = [...PAGES.map((p) => p.href)].reverse();
    const gs = portalGroups(true, sortPages(PAGES, order));
    expect(gs.map((g) => g.group)).toEqual(['問題演習', '暗記カード', 'リスニング', '解説・資料']);
    expect(gs.flatMap((g) => g.pages)).toHaveLength(PAGES.length);
    expect(gs.find((g) => g.group === '暗記カード')?.pages.map((p) => p.href)).toEqual(['./ichimon/', '#/machigai', './chiri/', './kobun330/', './wabun/']);
  });
});

describe('勉強ホーム：名前', () => {
  it('変えた名前を出し、空・元の名前と同じなら元に戻す', () => {
    const l1 = rename(EMPTY_LAYOUT, 'a', '  英作文  ', 'A');
    expect(nameOf(l1, pages[0])).toBe('英作文');
    expect(nameOf(rename(l1, 'a', '', 'A'), pages[0])).toBe('A');
    expect(rename(l1, 'a', 'A', 'A').names).toEqual({});
  });
  it('長すぎる名前は30文字で切る', () => {
    expect(rename(EMPTY_LAYOUT, 'a', 'あ'.repeat(40), 'A').names.a).toHaveLength(30);
  });
});

describe('勉強ホーム：保存した形を読む', () => {
  it('形が違うところは捨てる（重なった href・空の名前・数でない時刻）', () => {
    expect(parseLayout({ order: ['a', 'a', 3, '', 'b'], names: { a: ' x ', b: '', c: 5 }, hidden: ['c', 'c', 1], at: 'x' })).toEqual({
      order: ['a', 'b'],
      names: { a: 'x' },
      hidden: ['c'],
      at: 0,
    });
    expect(parseLayout(null)).toEqual(EMPTY_LAYOUT);
  });
  it('新しいほうを選ぶ（同じなら何もしない）', () => {
    const l = (at: number) => ({ ...EMPTY_LAYOUT, at });
    expect(newer(l(1), l(2))).toBe('remote');
    expect(newer(l(3), l(2))).toBe('local');
    expect(newer(l(2), l(2))).toBe(null);
  });
});

describe('勉強ホーム：入口を隠す', () => {
  it('隠した入口を出さず、戻すとまた出す', () => {
    const l1 = setHidden(EMPTY_LAYOUT, 'c', true);
    expect(shownPages(pages, l1.hidden).map((p) => p.href)).toEqual(['a', 'b', 'd']);
    expect(setHidden(l1, 'c', true).hidden).toEqual(['c']);
    expect(setHidden(l1, 'c', false).hidden).toEqual([]);
  });
  it('hidden がない古い保存は、何も隠していないとして読む', () => {
    expect(parseLayout({ order: ['a'], names: {}, at: 5 }).hidden).toEqual([]);
  });
  it('隠した入口があっても、並べ替えで隠した入口の位置は変えない（戻すと元の場所に出る）', () => {
    // a b c d のうち b を隠し、見えている a c d の見出しで c を先頭へ
    expect(reorderGroup(['a', 'b', 'c', 'd'], ['c', 'a', 'd'])).toEqual(['c', 'b', 'a', 'd']);
  });
  it('暗記カードの入口を全部隠すと、その見出しは出ない', () => {
    const cards = PAGES.filter((p) => p.group === '暗記カード').map((p) => p.href);
    const gs = portalGroups(true, shownPages(PAGES, cards));
    expect(gs.map((g) => g.group)).not.toContain('暗記カード');
  });
});
