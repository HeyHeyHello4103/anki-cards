// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import type { Rec } from '../src/cards/types';
import { closeCards } from './cards/harness';
import { runPage, withRecs } from './cards/page';

// 鉄壁の区分：10セクションずつの5区分（#1〜#10・#11〜#20・#21〜#30・#31〜#40・#41〜#50。2026-12-21。docs/WABUN.md）。
// 前の5セクションずつの名前は s5 に残し、3回目以降のそろえ（TANGO_BATCHES）はそれで選ぶ。
type Card = { id: string; sec?: string; s5?: string; h?: string; m?: string };
type Deck = { key: string; name?: string; parent?: string; label?: string; kind?: string; cards: Card[] };
type Fns = { tangoDecks: (base: Deck[], more?: Record<string, unknown>) => Deck[]; applyTangoSolid: () => boolean };
const page = await runPage<Fns>('wabun', { names: ['tangoDecks', 'applyTangoSolid'] });
const load = page.fns.tangoDecks;
afterAll(closeCards);
const card = (n: number): Card => ({ id: 'tp-' + String(n).padStart(4, '0'), h: 'w' + n, m: 'm' + n });

describe('鉄壁の区分（10セクションずつ）', () => {
  it('英和：本のセクションから #1〜#10 などの区分にし、前の5セクションずつの名前を s5 に残す', () => {
    const tp: Deck[] = [{ key: 'tp', name: '鉄壁', cards: [card(1), card(600), card(726), card(1530), card(1800)] }];
    const s1 = {
      add: [
        { after: 'tp-0600', id: 'tp-0600a', h: 'a', m: 'a' },                     // 区分の指定なし：前のカードと同じ
        { after: 'tp-1530', id: 'tp-1530a', h: 'b', m: 'b', sec: '#46〜#50' },   // 前の5セクションずつの名前で指定
      ],
    };
    const [d] = load(tp, s1);
    const got = Object.fromEntries(d.cards.map((c) => [c.id, [c.sec, c.s5]]));
    expect(got).toEqual({
      'tp-0001': ['#1〜#10', '#1〜#5'],
      'tp-0600': ['#1〜#10', '#6〜#10'],
      'tp-0600a': ['#1〜#10', '#6〜#10'],
      'tp-0726': ['#11〜#20', '#11〜#15'],
      'tp-1530': ['#31〜#40', '#36〜#40'],
      'tp-1530a': ['#41〜#50', '#46〜#50'],
      'tp-1800': ['#41〜#50', '#41〜#45'],
    });
    expect(new Set(d.cards.map((c) => c.sec)).size).toBe(4);
  });

  it('和英：セクション番号から英和と同じ区分にする', () => {
    const tp: Deck[] = [{ key: 'tp', name: '鉄壁', cards: [card(1)] }];
    const s1 = { decks: [{ key: 'tpx', parent: 'tp', label: '和英', cards: [{ id: 'x1', sec: '#12 多義語・1' }, { id: 'x2', sec: '#50 難単語・4' }, { id: 'x3', sec: '#10 場所・領域・範囲' }] }] };
    const decks = load(tp, s1);
    const x = decks.find((d) => d.key === 'tpx')!;
    expect(x.cards.map((c) => [c.sec, c.s5])).toEqual([['#11〜#20', '#11〜#15'], ['#41〜#50', '#46〜#50'], ['#1〜#10', '#6〜#10']]);
  });

  it('そろえ（TANGO_BATCHES）は前の5セクションずつの名前（s5）で選ぶ。#16〜#20 は 12/1 14:55 に定着済みにした', () => {
    const at = 1796104542514, last = at - 3_600_000, one: Rec = { due: at, iv: 3, ef: 2.5, reps: 1, last, first: last, g: 2, fg: 2, lapses: 0 };
    const [d] = load([{ key: 'tp', name: '鉄壁', cards: [card(1120), card(1150)] }]);
    expect(d.cards.map((c) => [c.sec, c.s5])).toEqual([['#11〜#20', '#11〜#15'], ['#11〜#20', '#16〜#20']]);
    Object.assign(page.decks.deckOf('tp') as object, { cards: d.cards });
    const recs: Record<string, Rec> = { 'tp-1120': one, 'tp-1150': one };
    expect(withRecs(page, recs, page.fns.applyTangoSolid)).toBe(true);
    expect(recs['tp-1120']).toBe(one);
    expect(recs['tp-1150']).toMatchObject({ iv: 7, reps: 2, last: at, first: last, g: 2 });
    expect(withRecs(page, recs, page.fns.applyTangoSolid)).toBe(false);   // 何度かけても同じ
    // 「あやしい」から始めた・忘れたことのある・あとから解いた記録は、そのまま
    for (const x of [{ fg: 1 }, { lapses: 1 }, { last: at + 1 }, { iv: 7 }]) expect(withRecs(page, { 'tp-1150': { ...one, ...x } }, page.fns.applyTangoSolid), JSON.stringify(x)).toBe(false);
  });
});
