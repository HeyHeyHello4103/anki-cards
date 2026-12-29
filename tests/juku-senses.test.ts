// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { Rec } from '../src/cards/types';
import { DAY, at, closeCards, rec } from './cards/harness';
import { SAMPLE, runPage } from './cards/page';

// 和訳表現の意味が2つ以上の熟語は、意味ごとに ✓△× をつけ、記録も意味ごとに持つ（本人の希望・2026-12-28。docs/WABUN.md）
type Sense = { m: string; e?: string; j?: string };
type Card = { id: string; m: string; t?: string; _j?: boolean; _je?: boolean; _t?: boolean; ss?: Sense[] };
type Fns = { sk: (c: Card) => string; recId: (k: string) => string; senses: (c: Card) => string[] };
afterEach(closeCards);

const NOW = at(12, 29, 12), DAY4 = at(12, 29, 4), SOLID = 1794960968447;
const SS: Sense[] = [{ m: '〜を断る', e: 'She {turned down} it.', j: '彼女は{断った}。' }, { m: '下げる' }];
const old = (id: string, m = id) => ({ id, sec: '句動詞', imp: 'A', h: id, m, e: '{' + id + '} the TV.', j: '{音量を下げて}。' });
/** 和訳表現のデッキを開く（turn_down だけ、意味ごとの例文がある） */
async function open(srs: Record<string, Rec> = {}) {
  const files = { ...SAMPLE.wabun.files, 'juku-decks.json': [{ key: 'v', cards: [old('turn_down', '断る／下げる'), old('q1'), old('q2'), old('q3'), old('q4')] }],
    'juku-add.json': { cards: [], je: [{ id: 'turn_down', imp: 'A' }] }, 'juku-sense.json': { turn_down: SS } };
  const page = await runPage<Fns>('wabun', { names: ['sk', 'recId', 'senses'], now: NOW, srs, data: { files } });
  page.st.deckKey = 'v';
  page.screen.restart();
  return { ...page, card: page.decks.cardsOf('v').find((c) => c.id === 'turn_down') as Card, front: () => page.$('#card').innerHTML, question: () => page.$('#card').innerHTML.split('fcans')[0], sense: () => page.st.sense };
}
const only = (srs: Record<string, Rec>) => Object.fromEntries(Object.entries(srs).filter(([k]) => k.startsWith('turn_down')));

describe('和訳表現の、意味ごとの○×', () => {
  it('意味ごとの例文がある和訳表現のカードだけ分ける。英訳表現・例文が1つのカード・例文のカードは今までどおり', async () => {
    const { fns, card } = await open();
    expect(fns.senses(card)).toEqual(['〜を断る', '下げる']);
    expect(fns.senses({ ...card, _je: true })).toEqual([]);
    expect(fns.senses({ ...card, ss: undefined })).toEqual([]);
    expect(fns.senses({ id: 'tp-1', _t: true, m: '名 あ；い' })).toEqual(['名 あ', '名 い']);   // 鉄壁
    expect(fns.senses({ id: 'x', _t: true, t: 'ex', m: 'あ；い' })).toEqual([]);
    expect(fns.senses({ id: '鉄緑 1', m: '' })).toEqual([]);
  });

  it('初めてのカード：表に全部の例文、答えに同じ番号の意味と訳。×にした意味だけ早めに、もう一度出たときはその例文だけ', async () => {
    const c = await open();
    expect(c.today.curCard()?.id).toBe('turn_down');
    expect(c.sense()?.open).toEqual([true, true]);
    expect(c.front()).toContain('①</span><p class="fcq en" lang="en">She <em>turned down</em> it.');
    expect(c.front()).toContain('②</span><p class="fcq en" lang="en"><em>turn_down</em> the TV.');
    expect(c.front()).toContain('それぞれ、色のついた部分の意味は？');
    expect(c.question()).not.toMatch(/断|下げ/);   // 表に答えを出さない
    c.key('w');
    expect(c.front()).toContain('②</span><span class="sx">下げる<span class="sj"><em>音量を下げて</em>。</span></span>');
    c.key('d');
    c.key('a');
    c.key('Enter');
    const srs = only(c.SRS);
    expect(Object.keys(srs).sort()).toEqual(['turn_down', 'turn_down~s0', 'turn_down~s1']);
    expect([srs['turn_down~s0'].iv, srs['turn_down~s1'].iv]).toEqual([7, 0]);
    expect(srs.turn_down).toMatchObject({ iv: 0, g: 1 });
    expect(srs.turn_down.last).toBeGreaterThanOrEqual(NOW);
    expect([srs.turn_down.ms, srs.turn_down.first]).toEqual([srs.turn_down.last, srs.turn_down.last]);
    const later = c.st.queue.findIndex((id, i) => i > 0 && id === 'turn_down');
    expect(later).toBeGreaterThan(1);   // ほかのカードをはさんでから、もう一度
    while (c.today.curCard()?.id !== 'turn_down') {
      c.key('w');
      c.key('d');
    }
    // もう一度出たとき：×にした意味だけ
    expect(c.sense()?.open).toEqual([false, true]);
    expect(c.question()).not.toContain('turned down');
    expect(c.front()).toContain('②</span>');
    expect(c.front()).toContain('<p class="fcask">色のついた部分の意味は？');
    c.key('w');
    expect(c.front()).toContain('まだ復習日ではない');
  });

  it('意味ごとに分ける前の1つの記録は、すべての意味に引き継ぐ', async () => {
    const one = rec({ iv: 3, ef: 2.3, reps: 2, due: DAY4, last: NOW - 3 * DAY, first: NOW - 5 * DAY, lapses: 1 });
    const c = await open({ turn_down: one });
    expect(c.sense()?.recs.map((r) => [r?.iv, r?.ef, r?.reps, r?.lapses])).toEqual([[3, 2.3, 2, 1], [3, 2.3, 2, 1]]);
    c.key('w');
    c.key('d');
    c.key('d');
    c.key('Enter');
    expect(c.SRS.turn_down).toMatchObject({ first: one.first, g: 2, lapses: 1 });
    expect(c.SRS.turn_down.iv).toBeGreaterThanOrEqual(6);   // 前の間隔3日×2.3 を日ならし
  });

  it('未学習に戻した熟語（id~r1）は、意味ごとの記録も新しいキーに付け、前の記録は書きかえない', async () => {
    const before = rec({ iv: 7, reps: 2, due: at(12, 30, 4), last: SOLID, first: SOLID });
    const c = await open({ turn_down: { ...before } });
    expect(c.sense()?.recs).toEqual([null, null]);   // 未学習から
    c.key('w');
    c.key('d');
    c.key('s');
    c.key('Enter');
    expect(Object.keys(only(c.SRS)).sort()).toEqual(['turn_down', 'turn_down~r1', 'turn_down~r1~s0', 'turn_down~r1~s1']);
    expect(c.SRS.turn_down).toEqual(before);
    expect(c.SRS['turn_down~r1']).toMatchObject({ iv: 1, g: 1, ms: c.SRS['turn_down~r1'].last });
    expect(c.senses.senseCard(c.card as never)?.recs.map((r) => r?.iv)).toEqual([7, 1]);   // 次に開いたときも、意味ごとの記録を使う
  });

  it('鉄壁のキーは前と同じ。記録のキーから元の id を取り出せる', async () => {
    const c = await open();
    expect(c.mod.page.senseKey({ id: 'tp-1', q: '', a: '', m: 'a；b', _t: true } as never, 1)).toBe('tp-1~s1');
    for (const k of ['x', 'x~s0', 'x~s12', 'x~cz', 'x~r1', 'x>je', 'x~r1>je', 'x~r1~s1']) expect(c.fns.recId(k), k).toBe('x');
    expect(c.fns.recId('鉄緑 1〜4 No.1')).toBe('鉄緑 1〜4 No.1');
  });
});
