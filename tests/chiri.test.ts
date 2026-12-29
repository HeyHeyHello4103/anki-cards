import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { check } from '../tools/chiri-data.mjs';

// 地理 一問一答カード（chiri/。docs/CHIRI.md）
const page = fs.readFileSync(new URL('../chiri/index.html', import.meta.url), 'utf8');

describe('地理 一問一答カード：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-chiri"）', () => {
    expect(page).toContain('<script type="text/x-chiri" id="app">');
    expect(page).toContain('src="/src/chiri/bridge.ts"');
  });
  it('カードの中身は平文のファイルから読まない（data.bin を bridge.ts が開く）', () => {
    expect(page).not.toMatch(/getJSON\("chiri-data\.json"\)|fetch\("maps\.json"\)/);
    expect(page).toContain('window.CHIRI.data');
  });
  it('国の特徴：表は国の位置の地図、答えを出すと同じ場所の地名入りの地図に差しかえる', () => {
    expect(page).toContain('class="fcmap cfmap" data-q="');
    expect(page).toContain('fm.innerHTML = mapSVG(flipped ? fm.dataset.a : fm.dataset.q)');
  });
  it('取り込み欄と、勉強ホームへ戻るリンクがある', () => {
    for (const id of ['mig', 'migLead', 'migTx', 'migGo', 'migMsg', 'sync']) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('<a class="home" href="../">');
  });
});

describe('地理 一問一答カード：データの確かめ', () => {
  const card = (id: string, extra = {}) => ({ id, q: '問', a: '答', ...extra });
  const maps = { regions: { r1: {}, r2: {} }, items: { m1: { r: 'r1' }, l1: { r: 'r1' }, a1: { r: 'r1', b: 'l1' }, a2: { r: 'r1', b: 'x2' }, x2: { r: 'r2' } } };
  it('正しい形なら枚数を返す', () => {
    expect(check({ decks: [{ key: 'a', name: 'A', cards: [card('x'), card('y', { map: 'm1', ss: ['1', '2'] })] }] }, maps)).toBe(2);
  });
  it('国の特徴の地図（表の lmap・答えの map と先に描く b）も確かめる', () => {
    expect(check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { lmap: 'l1', map: 'a1' })] }] }, maps)).toBe(1);
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { lmap: 'nai' })] }] }, maps)).toThrow();
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { lmap: 'l1', map: 'a2' })] }] }, maps)).toThrow();   // b が別の白地図
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { map: 'm9' })] }] }, { regions: {}, items: { m9: { r: 'zz' } } })).toThrow();
  });
  it('カードIDの重なり・ない地図・項目が1つの ss は止める', () => {
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x'), card('x')] }] }, maps)).toThrow();
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { map: 'nai' })] }] }, maps)).toThrow();
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { ss: ['1'] })] }] }, maps)).toThrow();
  });
});

describe('地理 一問一答カード：重要度（A・B・C）', () => {
  const m = /const IMP_SRC = \{\s*A: "([^"]*)",\s*B: "([^"]*)"\s*\};/.exec(page);
  it('ページに A・B のカードIDが書いてあり、重なっていない', () => {
    expect(m).not.toBeNull();
    const a = m![1].split(' '), b = m![2].split(' ');
    expect(a).toHaveLength(135);
    expect(b).toHaveLength(340);
    expect(new Set([...a, ...b]).size).toBe(a.length + b.length);
    for (const x of [...a, ...b]) expect(x).toMatch(/^(\d\d-\d\d|map-[a-z]+)$/);
  });
  it('絞り込みの行がある', () => {
    expect(page).toContain('of: impOf, items: IMP_ITEMS.map(');
    expect(page).toContain('function basePool(dk){ const m = IMPS[dk];');
  });
});
