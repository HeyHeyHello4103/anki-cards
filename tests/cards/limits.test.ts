// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ALL, NOLIM } from '../../src/lib/cardLimits';
import type { Card, Deck, PageDef, Rec } from '../../src/cards/types';
import { DAY, HOUR, MIN, at, cards, closeCards, deck, openCards, rec } from './harness';

// 1日の上限（src/cards/limits.ts）と、今日の分（src/cards/today.ts）。本人の希望・2026-12-21
afterEach(closeCards);
const NOW = at(12, 21, 20), TODAY = at(12, 21, 4);

/** カードを1枚ずつ足していくデッキ */
function builder(byImp = false) {
  const cs: Card[] = [], srs: Record<string, Rec> = {};
  const add = (sec: string, r?: Partial<Rec>) => {
    const id = 'c' + cs.length;
    cs.push(byImp ? { id, sec: '句動詞', imp: sec } : { id, sec });
    if (r) srs[id] = rec({ iv: 3, reps: 2, first: TODAY - 20 * DAY, ...r });
    return id;
  };
  return {
    cs, srs,
    due: (sec: string, ago: number, more: Partial<Rec> = {}) => add(sec, { due: TODAY - ago * DAY, last: TODAY - (ago + 3) * DAY, ...more }),
    done: (sec: string) => add(sec, { due: TODAY + 3 * DAY, last: TODAY + 9 * HOUR }),
    again: (sec: string) => add(sec, { due: NOW - 5 * MIN, iv: 0, last: NOW - 15 * MIN, lapses: 1 }),
    freshToday: (sec: string) => add(sec, { due: TODAY + DAY, iv: 1, first: TODAY + 8 * HOUR, last: TODAY + 8 * HOUR }),
    fresh: (sec: string) => add(sec),
    open: async (def: Partial<PageDef> = {}, ds?: Deck[]) => {
      const c = await openCards({ decks: ds ?? [deck('d', cs)], now: NOW, srs, def, loaded: false });
      return { ...c, set: (v: Parameters<typeof c.limits.limits.set>[1]) => void c.limits.limits.set(c.mod.page.limKey('d'), v), due: (whole = false) => c.today.dueInfo('d', whole) };
    },
  };
}
const byImp: Partial<PageDef> = { byImp: () => true, impOf: (c) => c.imp, imps: [['A', 'A'], ['B', 'B'], ['C', 'C']] };

describe('復習/日を分ける名前（limSecs・limOf）', () => {
  it('区分が2つ以上なら区分ごと、1つなら ALL。カードが増えたら数え直す', async () => {
    const b = builder();
    b.fresh('A');
    const c = await b.open();
    expect(c.limits.limSecs('d')).toEqual([]);
    expect(c.limits.limOf('d')(b.cs[0])).toBe(ALL);
    b.fresh('B');
    b.fresh('A');
    expect(c.limits.limSecs('d')).toEqual(['A', 'B']);
    expect(b.cs.map(c.limits.limOf('d'))).toEqual(['A', 'B', 'A']);
    expect(c.limits.limSecs('x')).toEqual([]);
  });
  it('重要度で分けるデッキ（英熟語）は、あるものだけを決まった順に', async () => {
    const b = builder(true);
    b.fresh('C');
    b.fresh('A');
    const c = await b.open(byImp);
    expect(c.limits.limSecs('d')).toEqual(['A', 'C']);
    expect(b.cs.map(c.limits.limOf('d'))).toEqual(['C', 'A']);
  });
});

describe('今日の枚数（newToday・revToday・newRoom）', () => {
  it('今日はじめて解いた分は新規、前から解いていた分は復習。絞り込みは関係ない', async () => {
    const b = builder();
    b.done('A');
    b.again('B');
    b.freshToday('A');
    b.due('A', 1);
    b.fresh('A');
    const c = await b.open();
    c.SEC.d = ['B'];
    expect([c.limits.newToday('d'), c.limits.revToday('d'), c.limits.newRoom('d')]).toEqual([1, 2, 9]);
    c.set({ n: 1 });
    expect(c.limits.newRoom('d')).toBe(0);
    b.cs.length = 0;   // 朝4時ちょうどに解いた分も、今日の分
    c.SRS.x = rec({ first: TODAY, last: TODAY });
    c.SRS.y = rec({ first: 1, last: TODAY });
    b.cs.push({ id: 'x' }, { id: 'y' });
    expect([c.limits.newToday('d'), c.limits.revToday('d')]).toEqual([1, 1]);
    c.set({ n: 0 });
    expect(c.limits.newRoom('d')).toBe(0);
  });
});

describe('dueInfo（今日の復習）', () => {
  it('期限の古い順の復習のあとに、新規を本の順で10枚（初めの上限）。復習は上限なし', async () => {
    const b = builder();
    const due = [2, 5, 3, 1, 4].map((ago) => [ago, b.due('A', ago)] as const).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
    const fresh = Array.from({ length: 12 }, () => b.fresh('A'));
    const c = await b.open();
    expect(c.due()).toEqual({ ids: [...due, ...fresh.slice(0, 10)], held: 0 });
  });
  it('区分ごとの復習/日：その区分で今日解いた分を引いた残りだけ出す。空欄の区分は全部。並びは期限の古い順', async () => {
    const b = builder();
    b.done('A');
    const a = [4, 3, 2].map((ago) => b.due('A', ago)), x = [3, 2, 1].map((ago) => b.due('B', ago));
    const c = await b.open();
    c.set({ r: { A: 2 } });
    expect(c.due()).toEqual({ ids: [a[0], x[0], x[1], x[2]], held: 2 });
  });
  it('絞り込んで解いても、数えるのはデッキ全体。whole なら絞り込みにかかわらず全体', async () => {
    const b = builder();
    b.done('A');
    b.done('A');
    const a = [3, 2, 1].map((ago) => b.due('A', ago)), x = [2, 1].map((ago) => b.due('B', ago));
    const c = await b.open();
    c.set({ r: { A: 3, B: 1 } });
    c.SEC.d = ['A'];
    expect(c.due()).toEqual({ ids: [a[0]], held: 2 });
    expect(c.due(true)).toEqual({ ids: [a[0], x[0]], held: 3 });
  });
  it('忘れたことのあるカードを先に選ぶ。今日の「できなかった」のやり直しは、上限に届いても出す', async () => {
    const b = builder();
    const old = b.due('A', 5), weak = b.due('A', 1, { lapses: 2 });
    b.due('B', 1);
    const x = b.again('B');
    const c = await b.open();
    c.set({ r: { A: 1, B: 0 } });
    expect(c.due()).toEqual({ ids: [weak, x], held: 2 });
    c.set({ r: { A: 2, B: 0 } });
    expect(c.due().ids).toEqual([old, weak, x]);
  });
  it('はじめての評価が「できなかった」「あやしい」だったカードも先に選ぶ', async () => {
    const b = builder();
    b.due('A', 5, { fg: 2 });
    const h = b.due('A', 1, { fg: 1 });
    const c = await b.open();
    c.set({ r: { [ALL]: 1 } });
    expect(c.due()).toEqual({ ids: [h], held: 1 });
  });
  it('新規/日：今日はじめて解いた分を引く。空欄（NOLIM）は全部', async () => {
    const b = builder();
    b.freshToday('A');
    b.freshToday('B');
    const fresh = Array.from({ length: 15 }, (_, i) => b.fresh(i % 2 ? 'A' : 'B'));
    const c = await b.open();
    c.set({ n: 4 });
    expect(c.due().ids).toEqual(fresh.slice(0, 2));
    c.set({ n: NOLIM });
    expect(c.due().ids).toEqual(fresh);
  });
  it('並べ方（sortDue）は、選んだあとの復習だけにかける', async () => {
    const b = builder();
    const due = [3, 2, 1].map((ago) => b.due('A', ago)), n = b.fresh('A');
    const c = await b.open({ sortDue: (_dk, cs) => [...cs].reverse() });
    c.set({ r: { [ALL]: 2 } });
    expect(c.due()).toEqual({ ids: [due[1], due[0], n], held: 1 });
  });
  it('ないデッキは空', async () => {
    const c = await builder().open();
    expect(c.today.dueInfo('x')).toEqual({ ids: [], held: 0 });
    expect(c.today.leftIds('x', true)).toEqual([]);
  });
});

describe('設定（limDeck・前の版の値の引き継ぎ・だれの設定か）', () => {
  it('前の欄（この端末だけ）の値は、まだ設定がなければ引き継ぐ。復習/日は区分に等分', async () => {
    const b = builder();
    b.due('A', 1);
    b.due('B', 1);
    localStorage.setItem('x-cards-newper', JSON.stringify({ 'd:ej': 3 }));
    localStorage.setItem('x-cards-revper', JSON.stringify({ 'd:ej': 5 }));
    localStorage.setItem('x-cards-revsec', JSON.stringify({ 'd:ej': [] }));
    const c = await b.open({ limKey: (dk) => dk + ':ej' });
    expect(c.limits.limDeck('d')).toEqual({ n: 3, r: { A: 3, B: 2 } });
    c.set({ n: 8 });
    expect(c.limits.limDeck('d')).toEqual({ n: 8 });
    expect(JSON.parse(localStorage.getItem('x-cards-limits') ?? '')).toMatchObject({ decks: { 'd:ej': { n: 8 } } });
  });
  it('2人目の人には、端末に残っている前の人の値を使わない。設定の置き場所も別', async () => {
    const b = builder();
    b.fresh('A');
    localStorage.setItem('x-cards-newper', JSON.stringify({ d: 3 }));
    const c = await b.open();
    expect(c.limits.limitsKey()).toBe('x-cards-limits');
    c.limits.openLimitStore(() => ':u2', c.app.readLocal);
    expect(c.limits.limitsKey()).toBe('x-cards-limits:u2');
    expect(c.limits.limDeck('d')).toEqual({});
  });
  it('英熟語：デッキで1つだった復習/日が残っていたら、重要度に同じくらいずつ分ける（2026-12-28）', async () => {
    const b = builder(true);
    const a = [4, 3, 2].map((ago) => b.due('A', ago)), y = [4, 3].map((ago) => b.due('B', ago)), z = [4, 3].map((ago) => b.due('C', ago));
    const c = await b.open(byImp);
    expect(c.due()).toEqual({ ids: [a[0], y[0], z[0], a[1], y[1], z[1], a[2]], held: 0 });
    c.set({ r: { A: 1, C: 0 } });
    expect(c.due()).toEqual({ ids: [a[0], y[0], y[1]], held: 4 });
    c.set({ n: 7, r: { [ALL]: 4 } });
    expect(c.limits.limDeck('d')).toEqual({ n: 7, r: { A: 2, B: 1, C: 1 } });
    expect(c.due()).toEqual({ ids: [a[0], y[0], z[0], a[1]], held: 3 });
  });
});

describe('「上限設定」の窓（editLimits）と、その横の枚数', () => {
  it('保存すると、すぐ今日の分を選び直して枚数も変わる', async () => {
    const b = builder();
    b.due('A', 2);
    b.due('B', 1);
    for (let i = 0; i < 12; i++) b.fresh('A');
    const c = await b.open();
    c.st.ready = true;
    c.app.decksLoaded();
    expect(c.text$('#limNow')).toBe('今日 新規 0 / 10・復習 0');
    expect(c.text$('#count')).toBe('残り12枚');
    c.$('#limBtn').click();
    const box = c.$<HTMLDialogElement>('dialog.lim');
    expect(box.open).toBe(true);
    expect(box.textContent).toContain('デッキd');
    const inputs = [...box.querySelectorAll('input')];
    expect(inputs).toHaveLength(3);   // 新規/日・A・B
    inputs[0].value = '２';
    inputs[1].value = '0';
    inputs[2].value = '';
    [...box.querySelectorAll('button')].find((x) => x.textContent === '保存')?.click();
    expect(c.limits.limDeck('d')).toEqual({ n: 2, r: { A: 0 } });
    expect(c.text$('#limNow')).toBe('今日 新規 0 / 2・復習 0');
    expect(c.text$('#count')).toBe('残り3枚');
  });
  it('英熟語は重要度の行。デッキがなければ窓を開かない', async () => {
    const b = builder(true);
    b.fresh('A');
    b.fresh('B');
    const c = await b.open(byImp);
    c.limits.editLimits(() => {});
    expect(document.querySelector('dialog.lim[open]')).toBeNull();
    c.st.deckKey = 'd';
    c.limits.editLimits(() => {});
    expect(c.text$('dialog.lim')).toMatch(/重要度の順に出す.*重要度A.*重要度B/);
  });
});

describe('待っているカード・今日の並び（relearnIds・leftIds・buildQueue・dayChanged・restIds・curCard）', () => {
  const night = () => {
    const b = builder();
    return { b, wait: [b.fresh('A'), b.fresh('A')] };
  };
  it('×をつけて10分待っているカードは、今日の分に1回だけ数える。待っている順に最後へ', async () => {
    const { b, wait } = night();
    b.srs[wait[0]] = rec({ due: NOW + 9 * MIN, iv: 0, last: NOW, first: NOW });
    b.srs[wait[1]] = rec({ due: NOW + 5 * MIN, iv: 0, last: NOW, first: NOW });
    const d = b.due('A', 1), tomorrow = b.due('A', -1);
    const c = await b.open();
    expect(c.today.relearnIds('d', false)).toEqual([wait[1], wait[0]]);
    expect(c.today.leftIds('d')).toEqual([d, wait[1], wait[0]]);
    expect(c.today.leftIds('d')).not.toContain(tomorrow);
    c.SEC.d = ['B'];
    expect(c.today.leftIds('d')).toEqual([]);
    expect(c.today.leftIds('d', true)).toHaveLength(3);
  });
  it('ちょうど10分たったときも、1回だけ', async () => {
    const { b, wait } = night();
    b.srs[wait[0]] = rec({ due: NOW, iv: 0, last: NOW - 10 * MIN, first: NOW - 10 * MIN });
    expect((await b.open()).today.leftIds('d')).toEqual(wait);   // もう1枚は未学習
  });
  it('朝4時をまたぐ待ち（3:55 の×）は、次の日の分', async () => {
    const { b, wait } = night(), t = at(12, 22, 3, 55);
    b.srs[wait[0]] = rec({ due: t + 10 * MIN, iv: 0, last: t, first: t });
    const c = await openCards({ decks: [deck('d', [b.cs[0]])], now: t, srs: b.srs, loaded: false });
    expect(c.today.leftIds('d')).toEqual([]);
    c.SRS[wait[0]] = rec({ due: at(12, 22, 4), iv: 0, last: t, first: t });   // ちょうど朝4時も次の日
    expect(c.today.leftIds('d')).toEqual([]);
  });
  it('buildQueue は今の絞り込みで、はじめのカードから。日を覚えて、朝4時をすぎたら dayChanged', async () => {
    const b = builder();
    const x = b.due('A', 1), y = b.due('B', 2);
    const c = await b.open();
    expect(c.today.dayChanged()).toBe(false);   // まだ作っていない
    c.today.buildQueue();
    expect(c.st.queue).toEqual([]);             // デッキを選ぶ前
    c.st.deckKey = 'd';
    c.st.qpos = 5;
    c.today.buildQueue();
    expect([c.st.queue, c.st.qpos, c.st.queueDay]).toEqual([[y, x], 0, '2026-12-21']);
    expect(c.today.curCard()?.id).toBe(y);
    c.st.qpos = 1;
    expect(c.today.restIds()).toEqual([x]);
    c.st.qpos = 2;
    expect([c.today.curCard(), c.today.restIds()]).toEqual([null, []]);
    c.st.mode = 'all';
    c.st.allPos = 1;
    expect(c.today.curCard()?.id).toBe(y);
    expect(c.today.restIds()).toEqual([y, x]);
    c.st.allPos = 9;
    expect(c.today.curCard()).toBeNull();
    const { vi } = await import('vitest');
    vi.setSystemTime(at(12, 22, 3, 59));
    expect(c.today.dayChanged()).toBe(false);
    vi.setSystemTime(at(12, 22, 4));
    expect(c.today.dayChanged()).toBe(true);
  });
});
