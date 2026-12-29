// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { idHash, spreadWin, startOfDay } from '../../src/lib/cardCore';
import type { Card, Deck, Grade, PageDef, Rec } from '../../src/cards/types';
import { DAY, at, cards, closeCards, deck, openCards, rec } from './harness';

// 評価のあとの次の復習の日と間隔（src/cards/intervals.ts）
afterEach(closeCards);

const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const day = (n: number) => TODAY + n * DAY;
const open = (decks: Deck[] = [deck('d', [])], def: Partial<PageDef> = {}, srs: Record<string, Rec> = {}) => openCards({ decks, now: NOW, def, srs, loaded: false });

describe('schedule（1枚の間隔）', () => {
  it('できた：1日 → 3日 → 前の間隔×易しさ。易しさは変わらない', async () => {
    const { schedule } = (await open()).intervals;
    let r = schedule(null, 2, NOW);
    const seen = [r];
    for (let i = 0; i < 4; i++) seen.push((r = schedule(r, 2, NOW)));
    expect(seen.map((x) => x.iv)).toEqual([1, 3, 8, 20, 50]);
    expect(seen.map((x) => x.reps)).toEqual([1, 2, 3, 4, 5]);
    expect(seen.map((x) => x.due)).toEqual([1, 3, 8, 20, 50].map(day));
    expect(new Set(seen.map((x) => x.ef))).toEqual(new Set([2.5]));
  });
  it('できなかった：10分後。続けて覚えた回数は0から、忘れた回数を1つ足し、易しさを0.2下げる（1.3まで）', async () => {
    const { schedule } = (await open()).intervals;
    let r = schedule(rec({ iv: 20, reps: 4, lapses: 1 }), 0, NOW);
    expect(r).toMatchObject({ iv: 0, reps: 0, lapses: 2, due: NOW + 600_000, last: NOW, g: 0, first: 1 });
    expect(r.ef).toBeCloseTo(2.3);
    for (let i = 0; i < 10; i++) r = schedule(r, 0, NOW);
    expect(r.ef).toBe(1.3);
    expect(r.lapses).toBe(12);
  });
  it('あやしい：はじめと×のあとは1日、そのあとは前の間隔の1.2倍（1日以上）。易しさを0.15下げる', async () => {
    const { schedule } = (await open()).intervals;
    expect(schedule(null, 1, NOW)).toMatchObject({ iv: 1, reps: 1, due: day(1), first: NOW, g: 1 });
    expect(schedule(rec({ iv: 10, reps: 3 }), 1, NOW)).toMatchObject({ iv: 12, reps: 4, due: day(12) });
    expect(schedule(rec({ iv: 1, reps: 2 }), 1, NOW).iv).toBe(1);
    expect(schedule(rec(), 1, NOW).ef).toBeCloseTo(2.35);
    expect(schedule(rec({ ef: 1.35 }), 1, NOW).ef).toBe(1.3);
  });
  it('「できた」は前より必ず1日以上のびる（2026-12-28。易しさ1.4999…の1日のカードが毎日出ていた）', async () => {
    const { schedule } = (await open()).intervals;
    let r = rec({ ef: 1.4999999999999998, iv: 1, reps: 3, lapses: 5 });
    const ivs = [];
    for (let i = 0; i < 5; i++) ivs.push((r = schedule(r, 2, NOW)).iv);
    expect(ivs).toEqual([2, 3, 4, 6, 9]);
  });
  it('はじめてのカードの記録の、全部の項目', async () => {
    const { schedule } = (await open()).intervals, base = { first: NOW, last: NOW };
    expect(schedule(null, 0, NOW)).toEqual({ ...base, g: 0, ef: 2.3, iv: 0, reps: 0, lapses: 1, due: NOW + 600_000 });
    expect(schedule(null, 1, NOW)).toEqual({ ...base, g: 1, ef: 2.35, iv: 1, reps: 1, lapses: 0, due: day(1) });
    expect(schedule(undefined, 2, NOW)).toEqual({ ...base, g: 2, ef: 2.5, iv: 1, reps: 1, lapses: 0, due: day(1) });
  });
  it('あやしい：続けて覚えた回数が0なら1日、1回からは前の間隔の1.2倍', async () => {
    const { schedule } = (await open()).intervals;
    expect([0, 1, 2].map((reps) => schedule(rec({ iv: 20, reps }), 1, NOW).iv)).toEqual([1, 24, 24]);
  });
  it('minIv は「できた」のときだけ、いちばん短い間隔', async () => {
    const { schedule } = (await open()).intervals;
    expect(schedule(rec({ iv: 7, reps: 2 }), 2, NOW, 30).iv).toBe(30);
    expect(schedule(rec({ iv: 20, reps: 2 }), 2, NOW, 30).iv).toBe(50);
    expect(schedule(rec({ iv: 7, reps: 2 }), 1, NOW, 30).iv).toBe(8);
    expect(schedule(rec({ iv: 7, reps: 2 }), 0, NOW, 30).iv).toBe(0);
  });
  it('元の記録は書きかえない。ほかの項目（はじめての評価など）は残す', async () => {
    const { schedule } = (await open()).intervals;
    const prev = Object.freeze(rec({ iv: 3, reps: 2, fg: 1, first: 5 }));
    expect(schedule(prev, 2, NOW)).toMatchObject({ fg: 1, first: 5, last: NOW });
    expect(prev.iv).toBe(3);
  });
  it('夜0時〜4時は前の日として数える', async () => {
    const { schedule } = (await open()).intervals;
    expect(schedule(null, 2, at(12, 21, 3, 59)).due).toBe(at(12, 21, 4));
    expect(schedule(null, 2, at(12, 21, 4)).due).toBe(at(12, 22, 4));
  });
});

describe('gradeRec・firstSolid（評価したあとの記録）', () => {
  const c: Card = { id: 'c' };
  it('はじめてで「できた」は、すぐ定着済み（定着の日数だけあける）', async () => {
    const { intervals } = await open([deck('d', [c])], { solidIv: (x) => (x.long ? 21 : 7) });
    expect(intervals.firstSolid(c, NOW)).toEqual({ ef: 2.5, iv: 7, reps: 2, due: day(7), lapses: 0, first: NOW, last: NOW, g: 2 });
    expect(intervals.gradeRec(c, null, 2, NOW)).toEqual(intervals.firstSolid(c, NOW));
    expect(intervals.gradeRec({ id: 'l', long: 1 }, null, 2, NOW).iv).toBe(21);
  });
  it('はじめてで「あやしい」「できなかった」は、ふつうの間隔', async () => {
    const { intervals } = await open([deck('d', [c])]);
    expect(intervals.gradeRec(c, undefined, 1, NOW)).toMatchObject({ iv: 1, reps: 1 });
    expect(intervals.gradeRec(c, undefined, 0, NOW)).toMatchObject({ iv: 0, lapses: 1 });
  });
  it('定着済みのカードの「できた」だけ keepIv 以上（英熟語の30日）', async () => {
    const { intervals } = await open([deck('d', [c])], { keepIv: () => 30 });
    const near = (r: Rec) => Math.round((r.due - TODAY) / DAY);
    const solid = intervals.gradeRec(c, rec({ iv: 7, reps: 2 }), 2, NOW);
    expect([solid.iv, near(solid)]).toEqual([30, 30]);
    expect(intervals.gradeRec(c, rec({ iv: 3, reps: 2 }), 2, NOW).iv).toBe(8);     // 学習中
    expect(intervals.gradeRec(c, rec({ iv: 7, reps: 1 }), 2, NOW).iv).toBe(3);     // 続けて1回だけ
    expect(intervals.gradeRec(c, rec({ iv: 7, reps: 2 }), 1, NOW).iv).toBe(8);
  });
});

describe('fixRec（定着済みにする）', () => {
  const c: Card = { id: 'c' };
  it('忘れたことのないカードは、期間の中の id で決まる日。間隔はその日まで', async () => {
    const { intervals } = await open([deck('d', cards('x', 3))]);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const r = intervals.fixRec({ id: 'k' + i }, null, NOW);
      expect(r.due).toBeGreaterThanOrEqual(at(1, 4, 4));
      expect(r.due).toBeLessThanOrEqual(at(1, 13, 4));
      expect(r).toEqual({ ef: 2.5, iv: Math.round((r.due - TODAY) / DAY), reps: 2, due: r.due, lapses: 0, first: NOW, last: NOW, g: 2, fx: 1 });
      expect(intervals.fixRec({ id: 'k' + i }, null, NOW + DAY).due).toBe(r.due);   // どの日に押しても・どの端末でも同じ日
      seen.add(r.due);
    }
    expect(seen.size).toBe(10);
  });
  it('忘れたことのあるカードは20日後（定着の日数が長ければその日数）を日ならし。記録の続きは引き継ぐ', async () => {
    const { intervals } = await open([deck('d', [c])]);
    const prev = rec({ lapses: 2, reps: 5, ef: 1.7, iv: 4, first: 9 });
    expect(intervals.fixRec(c, prev, NOW)).toEqual({ ef: 1.7, iv: 20, reps: 6, due: day(20), lapses: 2, first: 9, last: NOW, g: 2, fx: 1 });
    const long = await open([deck('d', [c])], { solidIv: () => 21 });
    expect(long.intervals.fixRec(c, prev, NOW).due).toBe(day(21));
  });
  it('忘れたことのあるカードは、期限の少ない日（12日後〜23日後）に置く', async () => {
    const cs = cards('x', 11);
    const srs = Object.fromEntries(cs.map((x, i) => [x.id, rec({ due: day(12 + i), iv: 9 })]));   // 12〜22日後に1枚ずつ。23日後だけ空き
    const { intervals } = await open([deck('d', cs)], {}, srs);
    expect(intervals.fixRec(c, rec({ lapses: 1 }), NOW)).toMatchObject({ due: day(23), iv: 23 });
  });
  it('同じ期間に確認するページ（地理・一問一答）は、期間の中で押したら、忘れたことがあってもその期間のうちに出す', async () => {
    const { intervals } = await open([deck('d', [c])], { fixWindows: [[0, 4, 10, 1]] });
    const prev = rec({ lapses: 3 });
    for (let d = 4; d <= 13; d++) {
      const r = intervals.fixRec(c, prev, at(1, d, 12));
      expect(r.due).toBeGreaterThan(at(1, d, 12));
      expect(r.due).toBeLessThanOrEqual(at(1, 14, 4));
      expect(r).toMatchObject({ lapses: 3, fx: 1 });
      expect(r.iv).toBeGreaterThanOrEqual(7);   // 定着済みのまま
    }
    expect(intervals.fixRec(c, prev, at(1, 3, 12)).due).toBe(at(1, 23, 4));   // 期間の前は20日後
    expect(intervals.fixRec(c, prev, at(1, 14, 12)).due).toBe(at(2, 3, 4));   // 期間のあとも
  });
});

describe('日ならし（quietDay・spreadIv・spreadRec）', () => {
  /** n 日後に loads[n] 枚の期限があるデッキ */
  const loaded = (pre: string, loads: Record<number, number>, more: Partial<Card> = {}) => {
    const srs: Record<string, Rec> = {}, cs: Card[] = [];
    for (const [n, k] of Object.entries(loads)) for (let i = 0; i < k; i++) {
      const id = pre + n + '-' + i;
      cs.push({ id, ...more });
      srs[id] = rec({ due: day(+n), iv: +n });
    }
    return { cs, srs };
  };
  const flat = (from: number, to: number, n: number, over: Record<number, number> = {}) =>
    Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, over[from + i] ?? n]));

  it('quietDay：いちばん少ない日。同じなら予定日に近い日、さらに同じなら早い日。今日までには置かない', async () => {
    const { quietDay } = (await open()).intervals;
    const pick = (target: number, iv: number, loads: Record<number, number>, other = 9) =>
      Math.round((quietDay(day(target), iv, TODAY, (d) => loads[Math.round((d - TODAY) / DAY)] ?? other) - TODAY) / DAY);
    expect(pick(20, 20, { 21: 1 })).toBe(21);
    expect(pick(20, 20, { 17: 1, 23: 1 })).toBe(17);
    expect(pick(20, 20, { 18: 1, 21: 1 })).toBe(21);
    expect(pick(20, 20, {})).toBe(20);
    expect(pick(20, 20, { 11: 0, 24: 0 })).toBe(20);   // 12〜23日後の外
    expect(pick(20, 20, { 12: 0 })).toBe(12);
    expect(pick(20, 20, { 23: 0 })).toBe(23);
    expect(pick(2, 10, { '-1': 0, 0: 0, 1: 3 })).toBe(1);
    expect(quietDay(day(-5), 4, TODAY, () => 0)).toBe(day(-5));   // 置ける日がなければ、そのまま
  });
  it('どの間隔でも、置く日は 4割前〜1割半後（それぞれ最低1日）の中', async () => {
    const { quietDay } = (await open()).intervals;
    for (let iv = 4; iv <= 200; iv += 7) {
      const [early, late] = spreadWin(iv);
      for (let i = -early - 2; i <= late + 2; i++) {
        const only = day(iv + i), got = quietDay(day(iv), iv, TODAY, (d) => (d === only ? 0 : 5));
        expect(got).toBe(i >= -early && i <= late && only > TODAY ? only : day(iv));
      }
    }
  });
  it('spreadIv：定着済みだった記録は、早めに置いても定着の日数を下回らない', async () => {
    const { spreadIv } = (await open(undefined, { solidIv: () => 7 })).intervals;
    expect(spreadIv({ id: 'x' }, 7, 4)).toBe(7);
    expect(spreadIv({ id: 'x' }, 8, 9)).toBe(9);
    expect(spreadIv({ id: 'x' }, 6, 4)).toBe(4);
  });
  it('4日未満の間隔（10分後・翌日・3日後）は動かさない', async () => {
    const { cs, srs } = loaded('a', { 1: 9, 3: 9 });
    const { intervals } = await open([deck('d', cs)], {}, srs);
    for (const iv of [0, 1, 3]) {
      const r = rec({ due: day(iv), iv });
      expect(intervals.spreadRec({ id: 'x' }, r, NOW)).toBe(r);
    }
  });
  it('4日ちょうどから動かす', async () => {
    const { cs, srs } = loaded('a', { 2: 1, 3: 1, 4: 1 });
    const { intervals } = await open([deck('d', cs)], {}, srs);
    expect(intervals.spreadRec({ id: 'x' }, rec({ due: day(4), iv: 4 }), NOW)).toMatchObject({ due: day(5), iv: 5 });
  });
  it('期限の少ない日に置き、間隔をその日までにそろえる。ほかの項目はそのまま', async () => {
    const { cs, srs } = loaded('a', flat(10, 25, 3, { 21: 1 }));
    const { intervals } = await open([deck('d', cs)], {}, srs);
    const r = rec({ due: day(20), iv: 20, ef: 1.9, lapses: 2 });
    expect(intervals.spreadRec({ id: 'x' }, r, NOW)).toEqual({ ...r, due: day(21), iv: 21 });
    expect(r.due).toBe(day(20));
  });
  it('自分の今の期限は数えない。2つのデッキにあるカードは1枚と数える', async () => {
    const { cs, srs } = loaded('a', flat(12, 23, 2));
    srs.x = rec({ due: day(20), iv: 9 });
    const mine = await open([deck('d', [...cs, { id: 'x' }])], {}, srs);
    expect(mine.intervals.spreadRec({ id: 'x' }, rec({ due: day(20), iv: 20 }), NOW).due).toBe(day(20));
    delete srs['a21-0'];   // 21日後は1枚。ただしもう1つのデッキにも同じカードがある
    const twice = await open([deck('d', cs), deck('e', cs.filter((c) => c.id === 'a21-1'))], {}, srs);
    expect(twice.intervals.spreadRec({ id: 'x' }, rec({ due: day(20), iv: 20 }), NOW).due).toBe(day(21));
  });
  it('組（groupOf）ごとに別々に数える', async () => {
    const a = loaded('a', flat(12, 23, 2, { 19: 0 })), b = loaded('b', flat(12, 23, 2, { 22: 0 }), { g: 'b' });
    const decks = [deck('a', a.cs), deck('b', b.cs)];
    const { intervals } = await open(decks, { groupOf: (c) => c.g ?? 'a', groupDecks: (g) => decks.filter((d) => d.key === g) }, { ...a.srs, ...b.srs });
    expect(intervals.spreadRec({ id: 'x' }, rec({ due: day(20), iv: 20 }), NOW).due).toBe(day(19));
    expect(intervals.spreadRec({ id: 'x', g: 'b' }, rec({ due: day(20), iv: 20 }), NOW).due).toBe(day(22));
  });
});

describe('今の予定を1回だけならす（levelPass・levelDues）', () => {
  const AT = at(12, 15, 0, 30), BEFORE = at(12, 14, 12);
  const def: Partial<PageDef> = { levelAt: { '': AT } };
  /** 同じ日に n 枚 */
  const pile = (n: number, more: Partial<Rec> = {}) => {
    const cs = cards('p', n);
    return { cs, srs: Object.fromEntries(cs.map((c) => [c.id, rec({ due: day(7), iv: 7, last: BEFORE, ...more })])) };
  };
  it('同じ日に集まった記録を空いた日に分け、lv を付ける。2回目は何もしない', async () => {
    const { cs, srs } = pile(10);
    const c = await open([deck('d', cs)], def, srs);
    expect(c.intervals.levelDues(NOW)).toBe(true);
    const per = new Map<number, number>();
    for (const x of cs) {
      const r = c.SRS[x.id];
      expect(r.due).toBeGreaterThanOrEqual(day(4));
      expect(r.due).toBeLessThanOrEqual(day(8));
      expect(r.iv).toBe(Math.max(7, Math.round((r.due - TODAY) / DAY)));
      expect(r.last).toBe(BEFORE);
      if (r.due !== day(7)) expect(r.lv).toBe(1);
      per.set(r.due, (per.get(r.due) ?? 0) + 1);
    }
    expect([...per.values()]).toEqual([2, 2, 2, 2, 2]);
    const done = JSON.stringify(c.SRS);
    expect(c.intervals.levelDues(NOW)).toBe(false);
    expect(JSON.stringify(c.SRS)).toBe(done);
  });
  it('間隔4日から動かす。3日までは動かさない', async () => {
    for (const [iv, moves] of [[4, true], [3, false]] as const) {
      const { cs, srs } = pile(6, { iv, due: day(iv) });
      const c = await open([deck('d', cs)], def, srs);
      expect(c.intervals.levelDues(NOW)).toBe(moves);
      closeCards();
    }
  });
  it('1枚だけなら動かさない（自分は数えない）', async () => {
    const { cs, srs } = pile(1);
    const c = await open([deck('d', cs)], def, srs);
    expect(c.intervals.levelDues(NOW)).toBe(false);
    expect(c.SRS).toEqual(srs);
  });
  it('決まりをそのまま書いたもの（毎回はじめから数え直す）と、同じ結果になる', async () => {
    let x = 3;
    const rnd = (n: number) => (x = (x * 1103515245 + 12345) % 2147483648) % n;
    // 終わりの4つは、並べ方の番号（idHash）が同じになる id
    const ids = [...cards('r', 120).map((c) => c.id), 'z-AaAa', 'z-AaBB', 'z-BBAa', 'z-BBBB'];
    const start = Object.fromEntries(ids.map((id) => [id, rec({ due: day(id[0] === 'z' ? 9 : 1 + rnd(14)), iv: id[0] === 'z' ? 9 : 3 + rnd(12), last: BEFORE })]));
    const want = JSON.parse(JSON.stringify(start)) as Record<string, Rec>;
    const dayOf = (id: string) => startOfDay(want[id].due), count = (d: number, but: string) => ids.filter((id) => id !== but && dayOf(id) === d).length;
    for (let moved = true; moved; ) {
      moved = false;
      const items = ids.filter((id) => !want[id].lv && want[id].iv >= 4 && dayOf(id) > TODAY).sort((a, b) => idHash(a) - idHash(b) || (a < b ? -1 : 1));
      for (const id of items) {
        const r = want[id], target = dayOf(id), [early, late] = spreadWin(r.iv);
        const days = Array.from({ length: early + late + 1 }, (_, i) => target + (i - early) * DAY).filter((d) => d > TODAY);
        const [best] = days.sort((a, b) => count(a, id) - count(b, id) || Math.abs(a - target) - Math.abs(b - target) || a - b);
        if (best === target) continue;
        const iv = r.iv + (best - target) / DAY;
        want[id] = { ...r, due: best, iv: r.iv >= 7 ? Math.max(7, iv) : iv, lv: 1 };
        moved = true;
      }
    }
    expect(Object.values(want).filter((r) => r.lv).length).toBeGreaterThan(30);
    const cs = ids.map((id) => ({ id }));
    for (const decks of [[deck('d', cs)], [deck('d', [...cs].reverse()), deck('e', cs.slice(0, 40))]]) {   // 並びが逆でも、2つのデッキに同じカードがあっても
      const c = await open(decks, def, start);
      c.intervals.levelDues(NOW);
      expect(c.SRS).toEqual(want);
      closeCards();
    }
  });
  it('「定着済みにする」・4日未満・今日までに来る分・1回ならした分・始めたあとに解いた分は動かさない', async () => {
    const { cs, srs } = pile(6, { iv: 2 });   // 7日後を混ませる
    const still = { f: rec({ fx: 1 }), s: rec({ iv: 3 }), l: rec({ lv: 1 }), n: rec({ last: AT }) };
    for (const [id, r] of Object.entries(still)) srs[id] = { ...rec({ due: day(7), iv: 7, last: BEFORE }), ...pickSet(r) };
    srs.t = rec({ due: TODAY, iv: 7, last: BEFORE });
    const before = JSON.stringify(srs);
    const c = await open([deck('d', [...cs, ...['f', 's', 'l', 'n', 't'].map((id) => ({ id }))])], def, srs);
    expect(c.intervals.levelDues(NOW)).toBe(false);
    expect(JSON.stringify(c.SRS)).toBe(before);
    function pickSet(r: Rec): Partial<Rec> {
      const base = rec();
      return Object.fromEntries(Object.entries(r).filter(([k, v]) => base[k] !== v));
    }
  });
  it('意味ごとの記録は、カードと同じ日に来るものだけ一緒に動かす', async () => {
    const { cs, srs } = pile(5, { iv: 2 });
    const c0: Card = { id: 'm', ss: ['1', '2', '3'] };
    Object.assign(srs, { m: rec({ due: day(7), iv: 7, last: BEFORE }), 'm~s0': rec({ due: day(7), iv: 7 }), 'm~s1': rec({ due: day(12), iv: 12 }), 'm~s2': rec({ due: day(7), iv: 7, fx: 1 }) });
    const c = await open([deck('d', [c0, ...cs])], def, srs);
    expect(c.intervals.levelDues(NOW)).toBe(true);
    expect(c.SRS.m.due).not.toBe(day(7));
    expect(c.SRS['m~s0']).toMatchObject({ due: c.SRS.m.due, lv: 1 });
    expect(c.SRS['m~s1']).toEqual(srs['m~s1']);
    expect(c.SRS['m~s2']).toEqual(srs['m~s2']);
  });
  it('1枚に2つの記録（英→日・日→英）があるページは、それぞれの中で数える', async () => {
    const cs = cards('j', 6), srs: Record<string, Rec> = {};
    for (const c of cs) {
      srs[c.id] = rec({ due: day(7), iv: 7, last: BEFORE });
      srs[c.id + '>je'] = rec({ due: day(9), iv: 7, last: BEFORE });
    }
    const c = await open([deck('d', cs)], { ...def, levelKeys: (x) => [x.id, x.id + '>je'], levelSplit: (k) => (k.endsWith('>je') ? '>je' : '') }, srs);
    expect(c.intervals.levelDues(NOW)).toBe(true);
    for (const suf of ['', '>je']) {
      const per = new Map<number, number>();
      for (const x of cs) per.set(c.SRS[x.id + suf].due, (per.get(c.SRS[x.id + suf].due) ?? 0) + 1);
      expect(Math.max(...per.values())).toBeLessThanOrEqual(2);
    }
  });
  it('どんな記録でも、1回の呼び出しで動き終わり、範囲の外には置かない。カードの並びが違っても同じ結果', async () => {
    let x = 7;
    const rnd = (n: number) => (x = (x * 1103515245 + 12345) % 2147483648) % n;
    const cs = cards('r', 400), srs = Object.fromEntries(cs.map((c) => [c.id, rec({ due: day(1 + rnd(30)), iv: 1 + rnd(40), last: BEFORE })]));
    const c = await open([deck('d', cs)], def, srs);
    c.intervals.levelDues(NOW);
    const after = JSON.parse(JSON.stringify(c.SRS)) as Record<string, Rec>;
    expect(c.intervals.levelDues(NOW)).toBe(false);
    for (const { id } of cs) {
      const moved = Math.round((after[id].due - srs[id].due) / DAY), [early, late] = spreadWin(srs[id].iv);
      expect(after[id].due).toBeGreaterThan(TODAY);
      expect(startOfDay(after[id].due)).toBe(after[id].due);
      if (srs[id].iv < 4) expect(moved).toBe(0);
      expect(moved).toBeGreaterThanOrEqual(-early);
      expect(moved).toBeLessThanOrEqual(late);
    }
    closeCards();
    const other = await open([deck('d', [...cs].reverse())], def, srs);
    other.intervals.levelDues(NOW);
    expect(other.SRS).toEqual(after);
  });
});

describe('評価のボタンに出す日は、押したあとの日と同じ', () => {
  it.each([0, 1, 2] as Grade[])('評価 %i', async (g) => {
    const cs = cards('x', 30), srs = Object.fromEntries(cs.slice(1).map((c, i) => [c.id, rec({ due: day(3 + (i % 9)), iv: 9 })]));
    srs['x-0'] = rec({ due: TODAY, iv: 4, reps: 3 });
    const c = await openCards({ decks: [deck('d', cs)], now: NOW, srs });
    const shown = c.text$('#g' + g);
    c.$('#card').click();
    c.$('#grade [data-g="' + g + '"]').click();
    const r = c.SRS['x-0'], days = Math.round((startOfDay(r.due) - TODAY) / DAY);
    expect(shown).toBe(g === 0 ? '10分後' : days === 1 ? '明日' : days + '日後');
  });
});
