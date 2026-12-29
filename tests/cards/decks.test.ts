// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { Deck, PageDef, Rec } from '../../src/cards/types';
import { DAY, at, cards, closeCards, deck, openCards, rec } from './harness';

// デッキ・カードと、その記録の見方（src/cards/decks.ts）、ページの違いの埋め方（src/cards/state.ts）
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const open = (decks: Deck[], def: Partial<PageDef> = {}, srs: Record<string, Rec> = {}) => openCards({ decks, now: NOW, def, srs, loaded: false });

describe('デッキ', () => {
  const tp = deck('tp', cards('a', 2), { name: '鉄壁', kind: 'tango' });
  const je = deck('tp2', cards('b', 1), { name: '鉄壁 和英カード', label: '和英', parent: 'tp', kind: 'tango' });
  const one = deck('one', [], { name: '付録' });

  it('deckOf・curDeck・kindOf・cardsOf：ないデッキでも止まらない', async () => {
    const c = await open([tp, je, one]);
    expect(c.decks.deckOf('tp2')).toBe(je);
    expect(c.decks.deckOf('x')).toBeUndefined();
    expect(c.decks.curDeck()).toBeUndefined();
    c.st.deckKey = 'tp';
    expect(c.decks.curDeck()).toBe(tp);
    expect([c.decks.kindOf('tp'), c.decks.kindOf('one'), c.decks.kindOf('x')]).toEqual(['tango', undefined, undefined]);
    expect([c.decks.cardsOf('tp2').length, c.decks.cardsOf('x')]).toEqual([1, []]);
  });
  it('deckTitle：子のデッキがあれば「親の名前 種類」、なければデッキの名前だけ', async () => {
    const c = await open([tp, je, one], { mainLabel: '英和' });
    expect(['tp', 'tp2', 'one', 'x'].map(c.decks.deckTitle)).toEqual(['鉄壁 英和', '鉄壁 和英', '付録', '']);
    // 親の種類の名前（mainLabel も label もない）が、デッキの名前と同じなら重ねない（地理）
    const d = await open([deck('p', [], { name: '地理プリント' }), deck('m', [], { name: '地図から答える', parent: 'p' })]);
    expect(['p', 'm'].map(d.decks.deckTitle)).toEqual(['地理プリント', '地理プリント 地図から答える']);
  });
  it('上の列（rows を省いたとき）：group ごとに1列。子のデッキは親のすぐ後ろ。隠すデッキは出さない', async () => {
    const ds = [deck('a', [], { group: '理科' }), deck('b', [], { group: '社会' }), deck('a2', [], { parent: 'a' }), deck('c', [], { group: '理科' }), deck('h', [], { group: '隠す' })];
    const c = await open(ds, { hidden: (d) => d.key === 'h' });
    expect(c.mod.page.rows().map((r) => [r.label, r.items.map((d) => ('key' in d ? d.key : d.wait))])).toEqual([['理科', ['a', 'a2', 'c']], ['社会', ['b']]]);
    const none = await open([deck('a', []), deck('b', [])]);
    expect(none.mod.page.rows()).toMatchObject([{ label: '', items: [{ key: 'a' }, { key: 'b' }] }]);
  });
});

describe('ページの違いを省いたとき（definePage）', () => {
  it('記録のキーはカードの id、意味は c.ss、意味の記録は「キー~s番号」、日ならしは全部のデッキで1組', async () => {
    const ds = [deck('d', cards('a', 1))];
    const { page } = (await open(ds)).mod;
    const c = { id: 'k', ss: ['1', '2'] };
    expect([page.recKey(c), page.senses(c), page.senses({ id: 'x' }), page.senses({ id: 'x', ss: '文字' }), page.senseKey(c, 1)]).toEqual(['k', ['1', '2'], [], [], 'k~s1']);
    expect([page.groupOf(c), page.groupDecks(''), page.levelKeys(c), page.levelSplit('k')]).toEqual(['', ds, ['k'], '']);
    expect([page.solidIv(c), page.keepIv(c), page.solidMark, page.limKey('d'), page.byImp('d'), page.impOf(c), page.form('d'), page.hidden(ds[0])]).toEqual([7, 0, false, 'd', false, '', null, false]);
    expect([page.checked('k', rec()), page.bulk(rec()), page.fixRecs(), page.senseLabel(c), page.partName(c)]).toEqual([true, false, false, '答え', '答え']);
    const due = cards('z', 3);
    expect(page.sortDue('d', due)).toBe(due);
  });
  it('recKey だけ変えると、意味の記録・ならす記録のキーも合わせて変わる', async () => {
    const { page } = (await open([], { recKey: (c) => c.id + '>je' })).mod;
    expect([page.senseKey({ id: 'k' }, 0), page.levelKeys({ id: 'k' })]).toEqual(['k>je~s0', ['k>je']]);
  });
});

describe('カードの記録', () => {
  it('stageOf：記録がない・自分で解いていない＝未学習、間隔が定着の日数以上＝定着済み、ほかは学習中', async () => {
    const [n, seed, l, s] = cards('a', 4);
    const c = await open([deck('d', [n, seed, l, s])], { checked: (_k, r) => r.last !== 99 }, { 'a-1': rec({ iv: 30, last: 99 }), 'a-2': rec({ iv: 6 }), 'a-3': rec({ iv: 7 }) });
    expect([n, seed, l, s].map(c.decks.stageOf)).toEqual(['none', 'none', 'learn', 'solid']);
    expect(c.decks.STAGE_NAME).toEqual({ solid: '定着済み', learn: '学習中', none: '未学習' });
    const long = await open([deck('d', [s])], { solidIv: () => 21 }, { 'a-3': rec({ iv: 20 }) });
    expect(long.decks.stageOf(s)).toBe('learn');
  });
  it('dueOf・statusOf：一覧に出す、記録のようす', async () => {
    const cs = cards('a', 4);
    const c = await open([deck('d', cs)], {}, { 'a-1': rec({ due: NOW, iv: 0 }), 'a-2': rec({ due: TODAY + DAY, iv: 3 }), 'a-3': rec({ due: NOW + 600_000, iv: 0 }) });
    expect(cs.map((x) => c.decks.statusOf(x, NOW))).toEqual(['未学習', '復習の時期', '間隔 3日', '間隔 10分']);
    expect([c.decks.dueOf(null), c.decks.dueOf(undefined), c.decks.dueOf(rec({ due: 5 }))]).toEqual([0, 0, 5]);
    expect(c.decks.recOf(cs[0])).toBeUndefined();
  });
});

describe('絞り込み', () => {
  it('区分 → 重要度 → 定着度の順に重ねる。空はすべて。複数選べる', async () => {
    const cs = cards('a', 12, (i) => ({ sec: '#' + (i % 3), imp: 'AB'[i % 2] }));
    const srs = { 'a-0': rec({ iv: 9 }), 'a-1': rec({ iv: 1 }) };
    const c = await open([deck('d', cs), deck('e', [])], { impOf: (x) => x.imp, imps: [['A', 'A'], ['B', 'B']] }, srs);
    const n = () => [c.decks.secPool('d').length, c.decks.impPool('d').length, c.decks.pool('d').length];
    expect(n()).toEqual([12, 12, 12]);
    c.SEC.d = ['#0', '#1'];
    expect(n()).toEqual([8, 8, 8]);
    c.IMP.d = ['A'];
    expect(n()).toEqual([8, 4, 4]);
    c.STA.d = ['none'];
    expect(n()).toEqual([8, 4, 3]);
    c.STA.d = ['solid'];
    expect(c.decks.pool('d').map((x) => x.id)).toEqual(['a-0']);
    c.st.deckKey = 'd';
    expect(c.decks.curCards()).toEqual(c.decks.pool('d'));
    c.SEC.d = c.IMP.d = c.STA.d = [];
    expect(n()).toEqual([12, 12, 12]);
    expect(c.decks.pool('e')).toEqual([]);
  });
});

describe('progressOf（進み具合）', () => {
  it('枚数・割合と、今日解いた枚数。待っているカード（rest）とまとめて付けた記録は、今日の枚数に数えない', async () => {
    const cs = cards('a', 8);
    const srs = {
      'a-0': rec({ iv: 7, last: NOW }), 'a-1': rec({ iv: 1, last: TODAY }), 'a-2': rec({ iv: 0, last: NOW }),
      'a-3': rec({ iv: 9, last: TODAY - 1 }), 'a-4': rec({ iv: 9, last: NOW - 5 }), 'a-5': rec({ iv: 9, last: NOW, seed: 1 }),
    };
    const c = await open([deck('d', cs)], { bulk: (r) => r.last === NOW - 5, checked: (_k, r) => !r.seed }, srs);
    expect(c.decks.progressOf(cs, new Set(['a-2', 'a-7']))).toEqual({ total: 8, seen: 5, solid: 3, learn: 2, none: 3, doneToday: 2, pct: 63, solidPct: 38 });
    expect(c.decks.progressOf(cs).doneToday).toBe(3);
    expect(c.decks.progressOf([])).toEqual({ total: 0, seen: 0, solid: 0, learn: 0, none: 0, doneToday: 0, pct: 0, solidPct: 0 });
  });
  it('夜0時をすぎても、朝4時までは同じ日に数える', async () => {
    const cs = cards('a', 1), srs = { 'a-0': rec({ last: at(12, 20, 22) }) };
    for (const [now, n] of [[at(12, 21, 3, 59), 1], [at(12, 21, 4), 0]]) {
      const c = await openCards({ decks: [deck('d', cs)], now, srs, loaded: false });
      expect(c.decks.progressOf(cs).doneToday).toBe(n);
      closeCards();
    }
    expect(DAY).toBe(86_400_000);
  });
});
