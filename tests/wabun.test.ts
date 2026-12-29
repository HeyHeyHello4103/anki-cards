// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { Card, Rec } from '../src/cards/types';
import { DAY, at, closeCards, rec } from './cards/harness';
import { runPage, withRecs } from './cards/page';

// 英語 復習カード（wabun/）だけの決まり。デッキの作り方は juku-decks・tango-sec、列は wabun-deck-rows、復習の日は cards/days.test.ts（docs/WABUN.md）
afterEach(closeCards);
const NOW = at(12, 29, 20);

describe('穴埋め（東大過去問など）', () => {
  it('「標準」と「穴埋め」は別の記録。選んだ形式はこの端末に覚える', async () => {
    const c = await runPage('wabun', { now: NOW });
    c.st.deckKey = 'todai';
    c.screen.restart();
    const chips = () => [...document.querySelectorAll<HTMLElement>('#filters button')].filter((b) => /標準|穴埋め/.test(b.textContent ?? ''));
    expect(chips().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['標準', 'true'], ['穴埋め', 'false']]);
    c.key('w');
    c.key('d');
    expect(Object.keys(c.SRS)).toEqual(['東大 2000 第2問']);
    chips()[1].click();
    expect(c.today.curCard()?.id).toBe('東大 2000 第2問');   // 穴埋めでは、まだ解いていない
    expect(c.$('.fccloze').textContent).toBe('I __.');
    c.key('w');
    expect(c.$('.fcans').innerHTML).toContain('<em>go</em>');
    c.key('d');
    expect(Object.keys(c.SRS)).toEqual(['東大 2000 第2問', '東大 2000 第2問~cz']);
    // 穴埋めの文がないカードは、どちらの形式でも同じ記録
    expect(c.decks.cardsOf('todai').map((x) => c.mod.page.recKey(x))).toEqual(['東大 2000 第2問~cz', '東大 2001 第2問', '東大 2002 第2問']);
    expect(JSON.parse(localStorage.getItem('wabun-cards-wmode') ?? '')).toEqual({ todai: 'cz' });
    const again = await runPage('wabun', { now: NOW });
    expect(again.mod.page.recKey(again.decks.cardsOf('todai')[0])).toBe('東大 2000 第2問~cz');
  });
});

describe('まだ自分で解いていないカード・まとめて付けた記録', () => {
  it('既習扱いにしただけのカード（SEED_LAST）は未学習に数える。10/2 に解いた鉄緑 1〜4 の30枚は別', async () => {
    const seed = rec({ iv: 30, last: 1790946000000, due: at(1, 20, 4) }), { mod: { page } } = await runPage('wabun');
    expect(page.checked('鉄緑 No.1', seed)).toBe(false);
    expect(page.checked('鉄緑 1〜4 No.30', seed)).toBe(true);
    expect(page.checked('鉄緑 1〜4 No.31', seed)).toBe(false);
    expect(page.checked('鉄緑 No.1', { ...seed, last: seed.last + 1 })).toBe(true);
  });
  it('まとめて定着済みにした時刻の記録は、「今日解いた枚数」に数えない', async () => {
    const { mod: { page } } = await runPage('wabun');
    for (const last of [1794960968447, 1795564039046, 1795698037840, 1796104542514]) expect(page.bulk(rec({ last })), String(last)).toBe(true);
    expect(page.bulk(rec({ last: NOW }))).toBe(false);
  });
});

describe('英単語の今日の復習の並べ方（sortDue）', () => {
  it('区分の枚数に合わせて全体に散らす。区分の中は、今日の「できなかった」→ 間違えたことのあるカード → 期限の古い順', async () => {
    const c = await runPage<{ sortDue: (dk: string, due: Card[]) => Card[] }>('wabun', { names: ['sortDue'], now: NOW });
    const make = (sec: string, n: number, pre: string): Card[] => Array.from({ length: n }, (_, i) => ({ id: pre + i, sec, _t: true }));
    const a = make('#1〜#10', 4, 'a'), b = make('#11〜#20', 2, 'b');
    Object.assign(c.decks.deckOf('tp') as object, { cards: [...a, ...b] });
    const old = { last: at(12, 20, 12), fg: 2 };
    [...a, ...b].forEach((x) => { c.SRS[x.id] = rec({ ...old }); });
    // 渡す順（期限の古い順）が区分の順と違っても、本の順の区分で散らす
    expect(c.fns.sortDue('tp', [...b, ...a]).map((x) => x.id)).toEqual(['a0', 'b0', 'a1', 'a2', 'b1', 'a3']);
    c.SRS.a3 = rec({ ...old, lapses: 1 });
    c.SRS.a2 = rec({ last: NOW - 600_000 });
    c.SRS.b1 = rec({ ...old, fg: 1 });
    expect(c.fns.sortDue('tp', [...a, ...b]).map((x) => x.id)).toEqual(['a2', 'b1', 'a3', 'a0', 'b0', 'a1']);
    expect(c.fns.sortDue('tetsu', b)).toBe(b);   // ほかのデッキは期限の古い順のまま
  });
});

describe('前の記録の直し', () => {
  it('fixJukuKnown：11/18 に「できた」で18日後になっていた定着済みの英熟語を、30日後に。ほかの記録は変えない', async () => {
    const c = await runPage<{ fixJukuKnown: () => boolean }>('wabun', { names: ['fixJukuKnown'] });
    const last = 1794960968447 + 3_600_000, one = rec({ g: 2, iv: 18, reps: 3, last, first: last, due: last + 18 * DAY });
    const recs: Record<string, Rec> = { get_by: one, 'get_by>je': { ...one }, 'tp-1': { ...one }, 'k~s1': { ...one }, later: { ...one, last: 1795014000000 }, other: { ...one, iv: 17 }, bad: { ...one, g: 1 } };
    const before = structuredClone(recs), run = () => withRecs(c, recs, c.fns.fixJukuKnown);
    expect(run()).toBe(true);
    const want = { ...one, iv: 30, due: new Date(2026, 10, 18, 4).getTime() + 30 * DAY };
    expect([recs.get_by, recs['get_by>je']]).toEqual([want, want]);
    for (const k of ['tp-1', 'k~s1', 'later', 'other', 'bad']) expect(recs[k], k).toEqual(before[k]);
    expect(run()).toBe(false);
  });
});
