// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageDef } from '../../src/cards/types';
import { HOUR, at, cards, closeCards, connectTo, deck, openCards, rec, visible, wait } from './harness';

// 勉強ホームの「今日やること」への知らせ（src/cards/report.ts。docs/TODAY.md）
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const decks = () => [
  deck('tp', cards('a', 3), { name: '鉄壁' }), deck('tp2', cards('b', 2), { name: '鉄壁', label: '和英', parent: 'tp' }),
  deck('v', cards('c', 1), { name: '和訳表現' }), deck('h', cards('h', 4), { name: '隠す' }),
];
const open = async (def: Partial<PageDef> = {}) => {
  const acc = connectTo('u1');
  const c = await openCards({ decks: decks(), now: NOW, srs: { 'a-0': rec({ last: 77, due: TODAY + 1e9, iv: 9 }) }, def: { hidden: (d) => d.key === 'h', mainLabel: '英和', ...def } });
  c.app.connect();
  await wait();
  const today = () => acc.docs.get('x-today') as { day: string; decks: Record<string, { n: string; left: number; last: number }>; at: number } | undefined;
  return { ...c, acc, today, wrote: () => acc.wrote.filter((n) => n === 'x-today').length };
};

describe('leftByDeck（知らせる項目）', () => {
  it('each：デッキごと。名前は上の列と同じ、残りは絞り込みにかかわらずデッキ全体。隠すデッキは知らせない', async () => {
    const c = await open();
    c.SEC.tp = ['ない区分'];
    expect(c.report.leftByDeck()).toEqual({ tp: { n: '鉄壁 英和', left: 2, last: 77 }, tp2: { n: '鉄壁 和英', left: 2, last: 0 }, v: { n: '和訳表現', left: 1, last: 0 } });
  });
  it('joined：子のデッキは親にまとめる（地理）', async () => {
    const c = await open({ report: 'joined' });
    expect(c.report.leftByDeck()).toEqual({ tp: { n: '鉄壁', left: 4, last: 77 }, v: { n: '和訳表現', left: 1, last: 0 } });
  });
});

describe('知らせるとき', () => {
  it('つないで3秒後に知らせる。変わらなければ書かない', async () => {
    const c = await open();
    await wait(2_900);
    expect(c.wrote()).toBe(0);
    await wait(100);
    expect(c.today()).toMatchObject({ day: '2026-12-20', at: NOW + 3_000 });
    c.report.report(true);
    expect(c.wrote()).toBe(1);
  });
  it('続けて解いているあいだは1分に1回まで。デッキが終わったら、すぐ', async () => {
    const c = await open();
    await wait(3_000);
    c.grade.gradeCard(1);
    await wait(3_000);
    expect(c.wrote()).toBe(1);
    await wait(57_000);
    expect([c.wrote(), c.today()?.decks.tp.left]).toEqual([2, 1]);
    c.grade.gradeCard(2);   // 鉄壁 英和が終わった
    await wait(3_000);
    expect([c.wrote(), c.today()?.decks.tp.left]).toEqual([3, 0]);
  });
  it('1分たたないうちに解いた分は、前に書いてからちょうど1分で書く', async () => {
    const c = await open();
    await wait(3_000);
    await wait(20_000);
    c.grade.gradeCard(1);
    await wait(39_999);
    expect(c.wrote()).toBe(1);
    await wait(1);
    expect(c.wrote()).toBe(2);
    expect(c.today()?.at).toBe(NOW + 63_000);
  });
  it('画面を離れるときと、日が変わったときも、すぐ', async () => {
    const c = await open();
    await wait(3_000);
    c.grade.gradeCard(1);
    visible('hidden');
    await wait();
    expect([c.wrote(), c.today()?.decks.tp.left]).toEqual([2, 1]);
    vi.setSystemTime(at(12, 21, 4));
    visible('visible');
    await wait(3_000);
    expect(c.today()).toMatchObject({ day: '2026-12-21', decks: { tp: { left: 2 } } });
  });
  it('触らずに開いたまま日が変わっても、新しい日の分を知らせる', async () => {
    const c = await open();
    await wait(3_000);
    expect(c.today()?.day).toBe('2026-12-20');
    await wait(8 * HOUR + 40_000);
    expect(c.today()?.day).toBe('2026-12-21');
  });
  it('書けなければ、次の機会にもう一度', async () => {
    const c = await open();
    c.acc.offline(true);
    await wait(3_000);
    expect(c.wrote()).toBe(0);
    c.acc.offline(false);
    c.report.report();
    expect(c.wrote()).toBe(1);
  });
  it('知らせないページ（一問一答）・ログインしていないときは、書かない', async () => {
    const c = await open({ report: 'none' });
    c.grade.gradeCard(2);
    await wait(100_000);
    c.report.report(true);
    expect(c.wrote()).toBe(0);
  });
});
