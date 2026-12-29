// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { jstParts } from '../../src/lib/cardCore';
import type { Card, Rec } from '../../src/cards/types';
import { DAY, PAGES, at, closeCards, rec, type PageName } from './harness';
import { runPage, withRecs, type Ran } from './page';

// 復習の日の、ページごとの決まり（確認の期間・日ならしの組・定着の日数）。間隔の計算そのものは intervals.test.ts
afterEach(closeCards);
const NOW = at(12, 15, 20), day = (n: number) => at(12, 15, 4) + n * DAY;
const ids = Array.from({ length: 40 }, (_, i) => 'x-' + i);
const md = (t: number) => {
  const p = jstParts(t);
  return [p.y, p.m + 1, p.d, p.h];
};

describe('「定着済みにする」の確認の日', () => {
  /** 40枚を now に「定着済みにする」。どれも from〜to の中で、2日以上に散らばる */
  const within = (c: Ran<unknown>, now: number, from: number, to: number, prev: Rec | null = null) => {
    const dues = ids.map((id) => c.intervals.fixRec({ id }, prev, now).due);
    expect(Math.min(...dues)).toBeGreaterThanOrEqual(from);
    expect(Math.max(...dues)).toBeLessThanOrEqual(to);
    expect(new Set(dues.map((d) => md(d)[3]))).toEqual(new Set([4]));   // 朝4時
    if (to > from + DAY) expect(new Set(dues).size).toBeGreaterThan(1);
  };
  const forgot = rec({ lapses: 2, ef: 2.1, reps: 3, iv: 3 });

  it('英語：二次試験の前の 2/1〜2/20', async () => {
    const c = await runPage('wabun');
    for (const now of [NOW, at(1, 5, 10), at(1, 31, 23)]) within(c, now, at(2, 1, 4), at(2, 20, 4));
  });
  it('古文・漢文：共通テストの前の 1/4〜1/13。1/4 の朝4時からあとに押したら 2/1〜2/20、そのあとは次の年', async () => {
    const c = await runPage('kobun330');
    for (const now of [NOW, at(1, 4, 2)]) within(c, now, at(1, 4, 4), at(1, 13, 4));   // 1/4 の夜0時〜4時は、まだ 1/3
    for (const now of [at(1, 4, 4), at(1, 31, 23)]) within(c, now, at(2, 1, 4), at(2, 20, 4));
    for (const id of ids) expect(md(c.intervals.fixRec({ id }, null, at(2, 5, 10)).due).slice(0, 2)).toEqual([2028, 1]);
  });
  it.each(['chiri', 'ichimon'] as const)('%s：共通テストの前の 1/4〜1/13。その期間に押しても、翌日〜1/14 にもう一度（2026-12-29 本人の決定）', async (p) => {
    const c = await runPage(p);
    for (const now of [NOW, at(12, 30, 12), at(1, 3, 23), at(1, 4, 3, 59)]) within(c, now, at(1, 4, 4), at(1, 13, 4));
    for (let d = 4; d <= 13; d++) {
      within(c, at(1, d, 12), at(1, d + 1, 4), at(1, 14, 4));
      within(c, at(1, d, 12), at(1, d + 1, 4), at(1, 14, 4), forgot);   // 忘れたことのあるカードも
    }
    for (const id of ids) expect(md(c.intervals.fixRec({ id }, null, at(1, 14, 4)).due)[0]).toBe(2028);
  });
  it.each(PAGES)('%s：忘れたことのあるカードは、ふだんは20日後（英語の和文英訳だけ21日後）。間隔・忘れた回数は残す', async (p) => {
    const c = await runPage(p), r = c.intervals.fixRec({ id: 'x' }, forgot, NOW);
    expect(r).toMatchObject({ due: day(p === 'wabun' ? 21 : 20), lapses: 2, fx: 1 });
  });
});

describe('定着の日数・はじめての「できた」', () => {
  it('英語：和文英訳は21日、英熟語・英単語は7日。英熟語は、定着済みで「できた」なら30日以上あける', async () => {
    const { intervals: { gradeRec }, mod: { page } } = await runPage('wabun');
    const w: Card = { id: 'w' }, j: Card = { id: 'j', _j: true }, t: Card = { id: 'tp-1', _t: true };
    expect([w, j, t].map((c) => page.solidIv(c))).toEqual([21, 7, 7]);
    expect([w, j, t].map((c) => gradeRec(c, null, 2, NOW).iv)).toEqual([21, 7, 7]);
    expect([w, j, t].map((c) => gradeRec(c, rec({ iv: 7, ef: 1.3, reps: 3 }), 2, NOW).iv)).toEqual([9, 30, 9]);
  });
  it.each(['kobun330', 'chiri', 'ichimon'] as const)('%s：どのカードも7日', async (p) => {
    const c = await runPage(p);
    for (const card of [{ id: 'a' }, { id: 'b', _kb: true }]) {
      expect(c.mod.page.solidIv(card)).toBe(7);
      expect(c.intervals.gradeRec(card, null, 2, NOW)).toMatchObject({ iv: 7, due: day(7) });
    }
  });
});

/** デッキ dk を、days 日後に期限の来るカード（日ごとの枚数）だけにする */
function fill(c: Ran<unknown>, dk: string, pre: string, days: Record<number, number>, flag: Partial<Card> = {}, last = at(12, 13, 10)): string[] {
  const deck = c.decks.deckOf(dk);
  if (!deck) throw new Error('デッキがありません: ' + dk);
  deck.cards = Object.entries(days).flatMap(([n, cnt]) => Array.from({ length: cnt }, (_, j) => {
    const card: Card = { id: pre + n + '-' + j, ...flag };
    c.SRS[c.mod.page.recKey(card)] = rec({ due: day(+n), iv: +n, last, first: at(12, 1) });
    return card;
  }));
  return deck.cards.map((x) => x.id);
}
const flat = (n: number, free: number[] = []): Record<number, number> => Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 10, free.includes(i + 10) ? 0 : n]));
const put = (c: Ran<unknown>, card: Card) => {
  const r = c.intervals.spreadRec(card, rec({ due: day(20), iv: 20 }), NOW);
  return [(r.due - day(0)) / DAY, r.iv];
};
async function empty<P extends PageName>(p: P): Promise<Ran<unknown>> {
  const c = await runPage<unknown>(p);
  c.mod.page.decks().forEach((d) => { d.cards = []; });
  return c;
}

describe('日ならしの組（いっしょに枚数を数えるデッキ）', () => {
  it('英語：英単語・英熟語・和文英訳は別々に数える。隠しているデッキ（京大など）は数えない', async () => {
    const c = await empty('wabun');
    fill(c, 'tp', 'tp-', flat(5, [20]), { _t: true });
    fill(c, 'v', 'j', flat(3, [18]), { _j: true });
    fill(c, 'tetsu', 'w', flat(3, [21]));
    fill(c, 'kyodai', 'k', { 21: 9 });
    expect(put(c, { id: 'tp-x', _t: true })).toEqual([20, 20]);
    expect(put(c, { id: 'jx', _j: true })).toEqual([18, 18]);
    expect(put(c, { id: 'wx' })).toEqual([21, 21]);
  });
  it('古文・漢文：古文（単語・例文・付録・文法）と漢文（句形・重要語など）を別々に数える', async () => {
    const c = await empty('kobun330');
    fill(c, 'k330', 'k330-', flat(3, [21]));
    fill(c, 'k330ex', 'k330-e', flat(2, [21, 19]));   // 19日後は例文だけ空いている
    fill(c, 'k330fu', 'k330-fu-', { 19: 1 });
    fill(c, 'kb', 'kb-', flat(4, [18]), { _kb: true });
    fill(c, 'kbex', 'kb-e', flat(4, [18]), { _kb: true });
    expect(put(c, { id: 'k330-x' })).toEqual([21, 21]);
    expect(put(c, { id: 'k330-fu-x' })).toEqual([21, 21]);
    expect(put(c, { id: 'kb-x', _kb: true })).toEqual([18, 18]);
  });
  it('地理：全部のデッキを合わせて数える', async () => {
    const c = await empty('chiri');
    fill(c, 'print', 'p', flat(2, [17, 22]));
    fill(c, 'map', 'm', flat(1, [17, 22]));
    fill(c, 'koku', 'c', flat(1, [22]));
    expect(put(c, { id: 'px' })).toEqual([22, 22]);
  });
});

describe('前からの予定を1回だけならす（ならし始めた時刻より前に解いた記録だけ）', () => {
  /** デッキ dk の、12/27（12日後）に集まった8枚をならす。[1日の最大, 動いた枚数] */
  const level = (c: Ran<unknown>, dk: string, flag: Partial<Card>, last: number) => {
    const list = fill(c, dk, 'z' + last, { 12: 8 }, flag, last), dues = () => list.map((id) => c.SRS[c.mod.page.recKey({ id, ...flag })].due);
    c.intervals.levelDues(NOW);
    const after = dues(), days = after.map((d) => (d - day(0)) / DAY);
    expect(Math.min(...days)).toBeGreaterThanOrEqual(7);
    expect(Math.max(...days)).toBeLessThanOrEqual(14);
    return [Math.max(...[...new Set(after)].map((d) => after.filter((x) => x === d).length)), after.filter((d) => d !== day(12)).length];
  };
  it.each([
    ['wabun', 'tp', { _t: true }, at(12, 14, 0)],
    ['wabun', 'v', { _j: true }, at(12, 15, 0, 30)],
    ['wabun', 'tetsu', {}, at(12, 15, 0, 30)],
    ['kobun330', 'k330', {}, at(12, 15, 0, 30)],
    ['kobun330', 'kb', { _kb: true }, at(12, 15, 0, 30)],
    ['chiri', 'print', {}, at(12, 15, 0, 30)],
    ['ichimon', 'bio', {}, at(12, 15, 0, 30)],
  ] as const)('%s の %s', async (p, dk, flag, start) => {
    const c = await empty(p);
    expect(level(c, dk, flag, start - 1)).toEqual([1, 7]);   // 8日に1枚ずつ
    expect(level(c, dk, flag, start)).toEqual([8, 0]);       // あとに解いた分は、解いたときにならしてある
  });
  it('隠しているデッキは動かさない', async () => {
    const c = await empty('wabun');
    expect(level(c, 'kyodai', {}, at(12, 10))).toEqual([8, 0]);
  });
});

describe('前の期間に入っている確認の日を、今の期間に置き直す', () => {
  type Fns = { applyFixMove: (now: number) => boolean; applySpreadFix: (now: number) => boolean };
  const f = (due: number, more: Partial<Rec> = {}) => rec({ due, iv: 50, fx: 1, last: at(12, 21, 20), ...more });

  it('古文・漢文（applyFixMove）：2/1〜2/20 の、忘れたことのない記録を 1/4〜1/13 へ。意味ごとの記録も。2回目は何もしない', async () => {
    const c = await runPage<Fns>('kobun330', { names: ['applyFixMove'] });
    Object.assign(c.decks.deckOf('k330') as object, { cards: ['a', 'b', 'c', 'd', 'はじめ', '終わり', '次の日', '次の月'].map((id) => ({ id })).concat([{ id: 'e', ss: ['い', 'ろ'], m: 'い ろ' } as Card]) });
    const recs: Record<string, Rec> = {
      a: f(at(2, 10, 4)),
      b: f(at(2, 10, 4), { lapses: 1 }),          // 忘れたことがある
      c: f(at(2, 10, 4), { fx: undefined }),      // 「定着済みにする」ではない
      d: f(at(1, 20, 4)),                         // 期間の外
      'e~s0': f(at(2, 3, 4)),
      'e~s1': rec({ due: at(1, 2, 4), iv: 5 }),
      もうないカード: f(at(2, 10, 4)),
      はじめ: f(at(2, 1, 0)),
      終わり: f(at(2, 20, 4)),
      次の日: f(at(2, 21, 0)),
      次の月: f(at(3, 1, 4)),
    };
    const before = structuredClone(recs), now = at(12, 25, 12), run = (t: number) => withRecs(c, recs, () => c.fns.applyFixMove(t));
    expect(run(now)).toBe(true);
    const to = (id: string) => c.intervals.fixRec({ id }, null, now).due;
    expect(recs.a).toEqual({ ...before.a, due: to('a'), iv: 50 + Math.round((to('a') - at(2, 10, 4)) / DAY) });
    expect(md(recs.a.due)[1]).toBe(1);
    expect(recs['e~s0'].due).toBe(to('e'));   // 意味ごとの記録も、カードの日
    for (const k of ['はじめ', '終わり']) expect(recs[k].due, k).toBe(to(k));
    for (const k of ['b', 'c', 'd', 'e~s1', 'もうないカード', '次の日', '次の月']) expect(recs[k], k).toEqual(before[k]);
    expect(Object.keys(recs).sort()).toEqual(Object.keys(before).sort());
    expect(run(now)).toBe(false);
  });
  it('古文・漢文：1/4 の朝4時からあとは何もしない', async () => {
    const c = await runPage<Fns>('kobun330', { names: ['applyFixMove'] });
    Object.assign(c.decks.deckOf('k330') as object, { cards: [{ id: 'a' }] });
    expect(withRecs(c, { a: f(at(2, 10, 4)) }, () => c.fns.applyFixMove(at(1, 4, 3, 59)))).toBe(true);
    expect(withRecs(c, { a: f(at(2, 10, 4)) }, () => c.fns.applyFixMove(at(1, 4, 4)))).toBe(false);
  });
  it('英語（applySpreadFix）：2/11〜2/21 の、忘れたことのない記録を 2/1〜2/20 の、カードの id で決まる日へ', async () => {
    const c = await runPage<Fns>('wabun', { names: ['applySpreadFix'] });
    const recs: Record<string, Rec> = {
      'tp-1': f(at(2, 15, 4)),
      'tp-2': f(at(2, 15, 4), { lapses: 1 }),
      'tp-3': f(at(2, 15, 4), { fx: undefined }),
      'w-1~cz': f(at(2, 21, 4)),
      get_by: f(at(2, 25, 4)),
    };
    const before = structuredClone(recs), run = () => withRecs(c, recs, () => c.fns.applySpreadFix(NOW));
    expect(run()).toBe(true);
    const to = (id: string) => c.intervals.fixRec({ id }, null, NOW).due;
    expect(recs['tp-1']).toEqual({ ...before['tp-1'], due: to('tp-1'), iv: 50 + Math.round((to('tp-1') - at(2, 15, 4)) / DAY) });
    expect(recs['w-1~cz'].due).toBe(to('w-1'));   // 穴埋め・日→英・意味ごとの記録も、カードの id で
    for (const k of ['tp-2', 'tp-3', 'get_by']) expect(recs[k], k).toEqual(before[k]);
    expect(run()).toBe(false);
  });
});
