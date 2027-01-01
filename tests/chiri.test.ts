// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { Card } from '../src/cards/types';
import { closeCards, htmlOf } from './cards/harness';
import { SAMPLE, runPage } from './cards/page';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { check } from '../tools/chiri-data.mjs';

// 地理 一問一答カード（chiri/。docs/CHIRI.md）
const page = htmlOf('chiri');
afterEach(closeCards);

describe('地理 一問一答カード：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-chiri"）', () => {
    expect(page).toContain('<script type="text/x-chiri" id="app">');
    expect(page).toContain('src="/src/chiri/bridge.ts"');
  });
  it('カードの中身は平文のファイルから読まない（data.bin を bridge.ts が開く）', () => {
    expect(page).not.toMatch(/fetch\(|\.json"/);
    expect(page).toContain('window.CHIRI.data.decks');
  });
  it('国の特徴：表は国の位置の地図、答えを出すと同じ場所の地名入りの地図に差しかえる', async () => {
    const maps = { regions: { r1: { w: 100, h: 50, name: 'ヨーロッパ', land: 'M0 0', lakes: '', borders: '' } }, items: { l1: { r: 'r1', s: [{ t: 'pt', x: 1, y: 2 }] }, a1: { r: 'r1', b: 'l1', s: [], l: [{ s: '地名', x: 1, y: 1, w: 10 }] } } };
    const cards = [{ id: 'c1', q: '国', a: '答え', name: 'ある国', sheet: '国', t: 'cf', f: '自然', lmap: 'l1', map: 'a1' }];
    const c = await runPage('chiri', { data: { data: { decks: [{ key: 'koku', name: '国の特徴', group: '国', cards }] }, maps } as never });
    const map = () => c.$('#card .cfmap');
    expect(map().querySelectorAll('circle')).toHaveLength(1);
    expect(map().textContent).not.toContain('地名');
    c.key('w');
    expect(map().querySelectorAll('circle')).toHaveLength(1);   // 国の位置の上に地名を重ねる
    expect(map().textContent).toContain('地名');
    c.key('w');
    expect(map().textContent).not.toContain('地名');
  });
  it('国の気候：答えを出すと、気候区を塗って記号を書いた地図に差しかえる', async () => {
    const maps = { regions: { r1: { w: 100, h: 50, name: 'チリ', land: 'M0 0', lakes: '', borders: '' } }, items: { l1: { r: 'r1', s: [{ t: 'cty', d: 'M0 0' }] }, k1: { r: 'r1', s: [{ t: 'kc', z: 'Cs', d: 'M1,1l2,2z' }, { t: 'kc', z: 'B"W', d: 'M1,1l2,2"z' }], l: [{ s: 'Cs', x: 1, y: 1, w: 10 }] } } };
    const cards = [{ id: 'country-chile-cli', q: 'チリ　気候', a: '北部：BW／中部：Cs', ss: ['北部：BW', '中部：Cs'], sx: '北から南へ', name: 'チリ', sheet: '国の気候', t: 'cf', f: '気候', lmap: 'l1', map: 'k1' }];
    const c = await runPage('chiri', { data: { data: { decks: [{ key: 'kikou', name: 'ケッペンの気候区', group: '地理', cards }] }, maps } as never });
    const map = () => c.$('#card .cfmap');
    expect(c.$('#card').textContent).toContain('どこがどの気候区か言う（2つ）');
    expect(map().querySelectorAll('.m-kc')).toHaveLength(0);
    c.key('w');
    expect([...map().querySelectorAll('.m-kc')].map((x) => x.getAttribute('class'))).toEqual(['m-kc kc-Cs', 'm-kc kc-BW']);   // 記号と線は決まった文字だけ通す
    expect(map().textContent).toContain('Cs');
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
  type Fns = { IMP_SRC: { A: string; B: string }; impOf: (c: Card) => string };
  it('ページに A・B のカードIDが書いてあり、重なっていない', async () => {
    const { IMP_SRC } = (await runPage<Fns>('chiri', { names: ['IMP_SRC'] })).fns;
    const a = IMP_SRC.A.split(' '), b = IMP_SRC.B.split(' ');
    expect(a).toHaveLength(135);
    expect(b).toHaveLength(340);
    expect(new Set([...a, ...b]).size).toBe(a.length + b.length);
    for (const x of [...a, ...b]) expect(x).toMatch(/^(\d\d-\d\d|map-[a-z]+)$/);
  });
  it('A・B に書いていないカードは C。重要度のないデッキ（国の特徴）もある。絞り込みの行の枚数にも出る', async () => {
    const c = await runPage<Fns>('chiri', { names: ['IMP_SRC', 'impOf'] }), [a, b] = [c.fns.IMP_SRC.A, c.fns.IMP_SRC.B].map((x) => x.split(' ').find((y) => /^\d/.test(y)));
    const imp = (id: string) => c.fns.impOf({ id });
    expect([imp('chiri-' + a), imp('chiri-' + b), imp('chiri-99-99')]).toEqual(['A', 'B', 'C']);
    const count = (k: string) => SAMPLE.chiri.data.decks[0].cards.filter((x) => imp(x.id) === k).length;
    c.IMP.print = ['A'];
    expect(c.decks.pool('print')).toHaveLength(count('A'));
    c.IMP.print = ['A', 'B', 'C'];
    expect(c.decks.pool('print')).toHaveLength(12);
  });
});
