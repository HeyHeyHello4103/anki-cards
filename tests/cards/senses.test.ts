// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card, PageDef, Rec } from '../../src/cards/types';
import { DAY, at, cards, closeCards, deck, openCards, rec } from './harness';

// 意味（答え）が2つ以上のカード（src/cards/senses.ts）と、その記録（src/cards/grade.ts の gradeSenses）
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const C3: Card = { id: 'm', q: '問', a: '答', ss: ['い', 'ろ', 'は'] };
const open = (srs: Record<string, Rec> = {}, def: Partial<PageDef> = {}, c: Card = C3) => openCards({ decks: [deck('d', [c, { id: 'z', q: 'z', a: 'z' }])], now: NOW, srs, def });
/** カードと意味ごとの記録（同じときに付けたもの） */
const split = (dues: number[], more: Partial<Rec> = {}): Record<string, Rec> => ({
  m: rec({ due: Math.min(...dues), last: 5, ms: 5, ...more }),
  ...Object.fromEntries(dues.map((due, i) => ['m~s' + i, rec({ due, iv: 3, reps: 2, last: 5 })])),
});

describe('senseCard（出すカードの状態）', () => {
  it('意味が1つ以下のカードは null', async () => {
    const { senses } = await open();
    for (const ss of [undefined, [], ['1']]) expect(senses.senseCard({ id: 'x', ss })).toBeNull();
  });
  it('はじめてのカードは全部の意味を評価する。押した場合の次の復習を出す', async () => {
    const { senses } = await open();
    expect(senses.senseCard(C3)).toMatchObject({ recs: [null, null, null], open: [true, true, true], cur: 0, done: false, nx: Array(3).fill(['7日後', '10分後', '明日']) });
  });
  it('意味ごとの記録があれば、期限の来た意味だけ。まだの意味は評価しない（予定がずれないように。2026-12-09）', async () => {
    const { senses, SRS, st } = await open(split([TODAY + 5 * DAY, TODAY, TODAY - DAY]));
    const s = senses.senseCard(C3);
    expect(s).toMatchObject({ open: [false, true, true], cur: 1 });
    expect(s?.nx[0]).toBeNull();
    expect(s?.recs[0]).toBe(SRS['m~s0']);
    st.mode = 'all';
    expect(senses.senseCard(C3)?.open).toEqual([true, true, true]);   // 全カードでは全部
  });
  it('どれも期限前なら（×のあとすぐもう一度出たとき）、いちばん近い意味だけ', async () => {
    const { senses } = await open(split([TODAY + 5 * DAY, NOW + 600_000, TODAY + 9 * DAY]));
    expect(senses.senseCard(C3)?.open).toEqual([false, true, false]);
    closeCards();
    const same = await open(split([TODAY + 5 * DAY, TODAY + 5 * DAY, TODAY + 9 * DAY]));
    expect(same.senses.senseCard(C3)?.open).toEqual([true, true, false]);
  });
  it('意味に分ける前に解いたカードは、カードの記録を引き継ぐ。カードだけあとで評価した（ms≠last）ときも同じ', async () => {
    const plain = await open({ m: rec({ iv: 9, reps: 3, due: TODAY, g: 1, fx: 1 }) });
    const s = plain.senses.senseCard(C3);
    expect(s?.recs).toEqual(Array(3).fill({ ef: 2.5, iv: 9, reps: 3, due: TODAY, lapses: 0, first: 1, last: 1 }));   // 評価・印は引き継がない
    closeCards();
    const old = split([1, 2, 3], { ms: 5, last: 9, iv: 30, due: TODAY });
    const c = await open(old);
    expect(c.senses.senseCard(C3)?.recs.map((r) => r?.iv)).toEqual([30, 30, 30]);
  });
  it('1枚にまとめたカード（mg）で、まだ解いていない読みは、はじめての答えとして出す', async () => {
    const srs = split([TODAY + 5 * DAY, TODAY + 5 * DAY, 1]);
    delete srs['m~s2'];
    const c = await open(srs, {}, { ...C3, mg: 1 });
    expect(c.senses.senseCard({ ...C3, mg: 1 })).toMatchObject({ open: [false, false, true], recs: [{ iv: 3 }, { iv: 3 }, null] });
    expect(c.senses.senseCard(C3)?.recs[2]).toMatchObject({ iv: 1 });   // まとめていないカードは引き継ぐ
  });
});

describe('印（markOf・setMark・toggleSense・judgeSense・passSense・backSense）', () => {
  const shown = (c: Awaited<ReturnType<typeof open>>) => [...document.querySelectorAll<HTMLElement>('.sn[data-i]')].map((b) => [b.querySelector('.mk')?.textContent, b.querySelector('.nx')?.textContent, b.classList.contains('cur')].join(' ')).concat(c.$('#gsub').classList.contains('cur') ? ['次へ'] : []);
  it('setMark：1つの意味に付く印は1つ', async () => {
    const { senses } = await open();
    const s = senses.senseCard(C3)!;
    for (const m of ['x', 'h', 'ok', ''] as const) {
      senses.setMark(s, 1, m);
      expect(senses.markOf(s, 1)).toBe(m);
      expect(s.ok.size + s.h.size + s.x.size).toBe(m ? 1 : 0);
    }
  });
  it('押すたびに ✓→×→△→✓。次の復習も変わり、そこが選ばれる', async () => {
    const c = await open();
    c.$('#card').click();
    expect(shown(c)).toEqual(['○ 7日後 true', '○ 7日後 false', '○ 7日後 false']);
    const row = () => c.$('.sn[data-i="1"]');
    row().click();
    expect(shown(c)[1]).toBe('✓ 7日後 true');
    row().click();
    expect(shown(c)[1]).toBe('× 10分後 true');
    expect(row().getAttribute('aria-pressed')).toBe('true');
    row().click();
    expect(shown(c)).toEqual(['○ 7日後 false', '△ 明日 true', '○ 7日後 false']);
    row().click();
    expect(shown(c)[1]).toBe('✓ 7日後 true');
    expect(c.st.flipped).toBe(true);   // 行を押しても、答えは隠れない
  });
  it('キー：上から順に D＝✓・S＝△・A＝×。全部つけたら「記録して次へ」。Backspace で1つ前へ', async () => {
    const c = await open();
    c.key('w');
    c.key('d');
    c.key('s');
    expect(shown(c)).toEqual(['✓ 7日後 false', '△ 明日 false', '○ 7日後 true']);
    c.key('Backspace');
    c.key('Backspace');
    c.key('Backspace');   // いちばん上では動かない
    expect(c.st.sense?.cur).toBe(0);
    c.key('a');
    c.key('Enter');       // 付いている印（△）はそのまま次へ
    c.key('Enter');       // 印がなければ✓
    expect(shown(c)).toEqual(['× 10分後 false', '△ 明日 false', '✓ 7日後 false', '次へ']);
    c.key('a');           // 全部つけたあとの A・S では何も起きない
    expect(c.SRS.m).toBeUndefined();
    c.key('d');
    expect(c.SRS.m).toMatchObject({ g: 1 });
    expect(c.st.queue).toEqual(['m', 'z', 'm']);
  });
  it('まだ復習日ではない意味は飛ばす。行に日付を出し、押しても変わらない', async () => {
    const c = await open(split([TODAY, TODAY + 5 * DAY, TODAY]));
    c.key('w');
    expect(c.text$('.sn.off')).toBe('－ろまだ復習日ではない（12/25）');
    c.key('2');
    expect(c.st.sense?.ok.size).toBe(0);
    c.key('d');
    expect(c.st.sense?.cur).toBe(2);
    c.key('Backspace');
    expect(c.st.sense?.cur).toBe(0);
  });
  it('意味が2つ以上のカードを出していないとき・もう記録したあとは、何もしない', async () => {
    const { senses, st } = await open();
    const submit = vi.fn();
    st.sense = null;
    senses.toggleSense(0);
    senses.pickSense(0);
    senses.paintSense(0);
    senses.backSense();
    senses.judgeSense('ok', submit);
    senses.passSense(submit);
    st.sense = { ...senses.senseCard(C3)!, done: true, cur: 3 };
    senses.toggleSense(0);
    senses.backSense();
    senses.judgeSense('ok', submit);
    senses.passSense(submit);
    expect(submit).not.toHaveBeenCalled();
    expect(st.sense.ok.size).toBe(0);
  });
  it('gradeSenses は、いま出しているカードの意味だけ記録する（ほかのカードに替わっていたら何もしない）', async () => {
    const c = await openCards({ decks: [deck('d', [C3, ...cards('a', 2)])], now: NOW });
    const old = c.senses.senseCard(C3)!;
    c.st.qpos = 1;
    c.st.sense = old;
    c.grade.gradeSenses();
    c.st.sense = null;
    c.grade.gradeSenses();
    expect([c.SRS, old.done, c.st.qpos]).toEqual([{}, false, 1]);
    c.st.qpos = 0;
    c.st.sense = { ...old, done: true };
    c.grade.gradeSenses();
    expect([c.SRS, c.st.qpos]).toEqual([{}, 0]);
  });
});

describe('senseHTML（答えの面の行）', () => {
  it('文字は HTML にしない。9つ目までは数字キー。ページの見出し・中身（senseLabel・senseText）を使える', async () => {
    const c = await open();
    const ss = Array.from({ length: 11 }, (_, i) => '<b>' + i);
    const html = c.senses.senseHTML(c.senses.senseCard({ id: 'n', ss })!);
    expect(html).toContain('<p class="fclab">答え</p>');
    expect(html).toContain('<span class="sx">&lt;b&gt;0</span>');
    expect(html.match(/<kbd/g)).toHaveLength(9);
    closeCards();
    const p = await open({}, { senseLabel: () => '読みと意味', senseText: (s, i) => '<i>' + s.ss[i] + '</i>' });
    expect(p.senses.senseHTML(p.senses.senseCard(C3)!)).toMatch(/読みと意味.*<i>い<\/i>.*<i>は<\/i>/);
  });
});

describe('gradeSenses（意味ごとの評価の記録）', () => {
  const grade = async (marks: string, srs: Record<string, Rec> = {}, fix = false, def: Partial<PageDef> = {}) => {
    const c = await open(srs, def);
    c.key('w');
    for (const m of marks) c.key({ o: 'd', h: 's', x: 'a' }[m] as string);
    if (fix) c.key('f');
    else c.$('#gsub').click();
    return c;
  };
  it.each([['ooo', 2, false], ['oho', 1, false], ['hhh', 1, false], ['oxo', 1, true], ['xho', 1, true], ['xxx', 0, true]] as const)('%s：カードの評価は %i、×があれば3枚あとにもう一度', async (marks, g, again) => {
    const c = await grade(marks);
    expect(c.SRS.m).toMatchObject({ g, fg: g, lapses: again ? 1 : 0, ms: NOW, last: NOW, first: NOW });
    expect([...marks].map((_, i) => c.SRS['m~s' + i].g)).toEqual([...marks].map((m) => ({ o: 2, h: 1, x: 0 })[m]));
    expect(c.st.queue).toEqual(again ? ['m', 'z', 'm'] : ['m', 'z']);
    expect(c.st.qpos).toBe(1);
  });
  it('印のない意味は✓。カードの記録は、いちばん早い日・いちばん小さい間隔', async () => {
    const c = await grade('h');
    expect(c.SRS['m~s1']).toMatchObject({ g: 2, iv: 7 });
    expect(c.SRS.m).toMatchObject({ due: TODAY + DAY, iv: 1, reps: 1, ef: c.SRS['m~s0'].ef });
  });
  it('評価しなかった意味の記録は変えず、カードのまとめには入れる', async () => {
    const srs = split([TODAY, TODAY + 2 * DAY, TODAY], { lapses: 4, first: 2, fg: 1 });
    const c = await grade('oo', srs);
    expect(c.SRS['m~s1']).toEqual(srs['m~s1']);
    expect(c.SRS.m).toMatchObject({ due: TODAY + 2 * DAY, iv: 3, g: 2, lapses: 4, first: 2, fg: 1 });
  });
  it('意味に分ける前のカード：評価しなかった意味も、引き継いだ記録を意味ごとに残す', async () => {
    const c = await open({ m: rec({ iv: 9, due: TODAY - DAY, reps: 3 }) });
    c.key('w');
    c.st.sense!.open[1] = false;
    c.$('#gsub').click();
    expect(c.SRS['m~s1']).toMatchObject({ iv: 9, due: TODAY - DAY });
    expect(c.SRS['m~s0'].due).toBeGreaterThan(NOW);
  });
  it('F：✓の意味だけ「定着済みにする」。×・△はふつうの評価', async () => {
    const c = await grade('oxh', {}, true);
    expect([0, 1, 2].map((i) => c.SRS['m~s' + i].fx)).toEqual([1, undefined, undefined]);
    expect([0, 1, 2].map((i) => c.SRS['m~s' + i].g)).toEqual([2, 0, 1]);
    expect(c.SRS.m).toMatchObject({ g: 1, lapses: 1 });
    expect(c.SRS.m.fx).toBeUndefined();
  });
  it('続けて押しても、記録は1回だけ', async () => {
    const c = await open();
    c.key('w');
    const s = c.st.sense!;
    c.grade.gradeSenses();
    const once = JSON.stringify(c.SRS);
    c.st.sense = s;
    c.grade.gradeSenses();
    expect(JSON.stringify(c.SRS)).toBe(once);
    expect(c.st.qpos).toBe(1);
  });
  it('定着済みのカードを復習した印（sd）は、使うページだけ', async () => {
    const srs = split([TODAY, TODAY, TODAY], { iv: 9 });
    expect((await grade('ooo', srs)).SRS.m.sd).toBeUndefined();
    closeCards();
    expect((await grade('ooo', srs, false, { solidMark: true })).SRS.m.sd).toBe(1);
    closeCards();
    expect((await grade('ooo', split([TODAY, TODAY, TODAY], { iv: 3, sd: 1 }), false, { solidMark: true })).SRS.m).not.toHaveProperty('sd');
  });
});
