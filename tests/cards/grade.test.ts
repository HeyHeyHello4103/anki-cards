// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageDef, Rec } from '../../src/cards/types';
import { DAY, at, cards, closeCards, deck, openCards, rec } from './harness';

// 評価・定着済みにする・1つ戻る（src/cards/grade.ts）
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const open = (n = 6, srs: Record<string, Rec> = {}, def: Partial<PageDef> = {}) => openCards({ decks: [deck('d', cards('a', n)), deck('e', cards('b', 2))], now: NOW, srs, def });

describe('gradeCard（答えが1つのカードの評価）', () => {
  it('記録して次へ。はじめての評価（fg）は、はじめの1回だけ付く', async () => {
    const c = await open();
    c.grade.gradeCard(1);
    expect(c.SRS['a-0']).toMatchObject({ g: 1, fg: 1, iv: 1, first: NOW, last: NOW });
    expect(c.today.curCard()?.id).toBe('a-1');
    expect(c.disk()).toEqual(c.SRS);
    c.st.qpos = 0;
    c.grade.gradeCard(2);
    expect(c.SRS['a-0']).toMatchObject({ g: 2, fg: 1, iv: 3 });
  });
  it('「できなかった」は3枚あとにもう一度。残りが少なければ最後に', async () => {
    const c = await open(6);
    c.grade.gradeCard(0);
    expect(c.st.queue).toEqual(['a-0', 'a-1', 'a-2', 'a-3', 'a-0', 'a-4', 'a-5']);
    expect(c.text$('#count')).toBe('残り6枚');
    closeCards();
    const few = await open(2);
    few.grade.gradeCard(0);
    expect(few.st.queue).toEqual(['a-0', 'a-1', 'a-0']);
    few.grade.gradeCard(2);
    few.grade.gradeCard(0);   // もう一度出たのも「できなかった」なら、またすぐ出る
    expect(few.today.curCard()?.id).toBe('a-0');
  });
  it('全カード：今日の並びは変えず、次のカードへ。最後の次は、はじめ', async () => {
    const c = await open(3);
    c.screen.setMode('all');
    c.grade.gradeCard(0);
    expect([c.st.allPos, c.st.queue]).toEqual([1, ['a-0', 'a-1', 'a-2']]);
    c.st.allPos = 2;
    c.grade.gradeCard(2);
    expect(c.st.allPos).toBe(0);
  });
  it('全カード：評価で絞り込みから外れたら、同じ位置に来たカードを飛ばさず出す', async () => {
    const c = await open(4);
    c.STA.d = ['none'];
    c.screen.setMode('all');
    c.st.allPos = 1;
    c.grade.gradeCard(2);
    expect(c.today.curCard()?.id).toBe('a-2');
    c.st.allPos = 2;
    c.grade.gradeCard(2);
    expect(c.today.curCard()?.id).toBe('a-0');
    c.st.allPos = 1;
    c.grade.gradeCard(2);
    c.grade.gradeCard(2);
    expect([c.today.curCard(), c.st.allPos]).toEqual([null, 0]);   // 絞り込みを外したら、はじめのカードから
    expect(c.text$('#card')).toContain('この条件に合うカードはありません');
  });
  it('カードがないときは何もしない', async () => {
    const c = await open(0);
    c.st.deckKey = 'd';
    c.screen.restart();
    c.grade.gradeCard(2);
    c.grade.fixCard();
    c.grade.gradeSenses();
    expect(c.SRS).toEqual({});
  });
  it('定着済みのカードを復習した印（sd）は、使うページだけ。次に学習中で解いたら消える', async () => {
    const srs = { 'a-0': rec({ iv: 9, reps: 2, due: TODAY }) };
    const c = await open(1, srs, { solidMark: true });
    c.grade.gradeCard(0);
    expect(c.SRS['a-0'].sd).toBe(1);
    c.grade.gradeCard(1);
    expect(c.SRS['a-0']).not.toHaveProperty('sd');
    closeCards();
    const none = await open(1, srs);
    none.grade.gradeCard(0);
    expect(none.SRS['a-0']).not.toHaveProperty('sd');
    closeCards();
    for (const [iv, sd] of [[6, undefined], [7, 1]] as const) {   // 定着済みは7日から
      const edge = await open(1, { 'a-0': rec({ iv, due: TODAY }) }, { solidMark: true });
      edge.grade.gradeCard(2);
      expect(edge.SRS['a-0'].sd).toBe(sd);
      closeCards();
    }
  });
});

describe('fixCard（定着済みにする）', () => {
  it('答えを出しているときだけ', async () => {
    const c = await open();
    c.key('f');
    expect(c.SRS).toEqual({});
    c.key('w');
    c.key('f');
    expect(c.SRS['a-0']).toMatchObject({ fx: 1, g: 2, fg: 2, iv: expect.any(Number) as number });
    expect(c.decks.stageOf({ id: 'a-0' })).toBe('solid');
    expect(c.today.curCard()?.id).toBe('a-1');
    c.key('w');
    c.$('#gfix').click();
    expect(c.SRS['a-1'].fx).toBe(1);
  });
});

describe('1つ戻る（undoLast・canUndo・clearUndo）', () => {
  it('記録・並び・位置が前に戻り、そのカードの答えの面に戻る。はじめてのカードは記録がなくなる', async () => {
    const prev = rec({ iv: 3, reps: 2, due: TODAY - DAY, last: 50 });
    const c = await open(3, { 'a-0': prev });
    const before = JSON.stringify(c.SRS), queue = c.st.queue.slice();
    c.key('w');
    c.key('f');
    c.key('w');
    c.key('a');
    expect(c.st.qpos).toBe(2);
    expect(c.$('#undo').hidden).toBe(false);
    c.$('#undo').click();
    expect(c.today.curCard()?.id).toBe('a-1');
    expect(c.st.flipped).toBe(true);
    expect(c.SRS['a-1']).toBeUndefined();
    expect(c.UNDONE).toEqual({ 'a-1': NOW });
    expect(c.st.queue).toEqual(queue);
    expect(c.$('#undo').hidden).toBe(true);   // 答えの面では出さない
    c.key('w');
    c.key('Backspace');
    expect(c.today.curCard()?.id).toBe('a-0');
    expect(JSON.stringify(c.SRS)).toBe(before);
    expect(c.disk()).toEqual(c.SRS);
    expect(JSON.parse(localStorage.getItem('x-cards-undone') ?? '')).toEqual({ 'a-0': NOW, 'a-1': NOW });
    expect(c.grade.canUndo()).toBe(false);
  });
  it('意味ごとの印も、付けたとおりに戻る。評価しなかった意味は戻さない', async () => {
    const c = await openCards({ decks: [deck('d', [{ id: 'm', q: 'q', a: 'a', ss: ['1', '2', '3'] }])], now: NOW, srs: { m: rec({ ms: 1, due: TODAY }), 'm~s0': rec({ due: TODAY }), 'm~s1': rec({ due: TODAY + 9 * DAY }), 'm~s2': rec({ due: TODAY }) } });
    const before = JSON.stringify(c.SRS);
    c.key('w');
    c.key('a');
    c.key('s');
    c.key('Enter');
    expect(c.SRS['m~s0'].g).toBe(0);
    c.key('Backspace');   // もう一度出ている m の問題の面から
    expect(JSON.stringify(c.SRS)).toBe(before);
    expect([0, 1, 2].map((i) => c.senses.markOf(c.st.sense!, i))).toEqual(['x', '', 'h']);
    expect(c.st.sense?.cur).toBe(3);
    expect(c.$('.sn[data-i="0"] .mk').textContent).toBe('×');
    c.key('Enter');
    expect(c.SRS['m~s0'].g).toBe(0);
  });
  it('デッキか出し方を変えたら戻れない。元に戻しても、前のものには戻らない', async () => {
    const c = await open();
    c.grade.gradeCard(2);
    c.screen.setMode('all');
    expect(c.grade.canUndo()).toBe(false);
    const saved = JSON.stringify(c.SRS);
    c.key('Backspace');
    c.grade.undoLast();
    c.screen.setMode('due');
    expect(c.grade.canUndo()).toBe(false);
    expect(JSON.stringify(c.SRS)).toBe(saved);
    c.grade.gradeCard(2);
    c.st.deckKey = 'e';
    c.screen.restart();
    expect(c.grade.canUndo()).toBe(false);
  });
  it('全カードでは、そのカードの位置に戻る。絞り込みから外れていても', async () => {
    const c = await open(4);
    c.STA.d = ['none'];
    c.screen.setMode('all');
    c.st.allPos = 2;
    c.grade.gradeCard(2);
    c.key('Backspace');
    expect([c.today.curCard()?.id, c.st.allPos, c.st.flipped]).toEqual(['a-2', 2, true]);
  });
  it('全カード：前から何枚目でも、解いたカードに戻る', async () => {
    const c = await open(4);
    c.screen.setMode('all');
    for (let i = 0; i < 3; i++) c.grade.gradeCard(2);
    for (const [i, id] of [[2, 'a-2'], [1, 'a-1'], [0, 'a-0']] as const) {
      c.grade.undoLast();
      expect([c.today.curCard()?.id, c.st.allPos, c.st.flipped]).toEqual([id, i, true]);
    }
  });
  it('全カード：解いたあとに絞り込みを変えて、そのカードが出ないとき：記録だけ戻し、ほかのカードの答えは開かない', async () => {
    const c = await open(4, { 'a-1': rec({ last: 5 }), 'a-3': rec({ last: 5 }) });
    c.screen.setMode('all');
    c.st.allPos = 2;
    c.grade.gradeCard(2);
    c.STA.d = ['learn'];
    c.screen.restart();
    expect(c.today.curCard()?.id).toBe('a-1');
    c.grade.undoLast();
    expect(c.SRS['a-2']).toBeUndefined();
    expect([c.today.curCard()?.id, c.st.flipped]).toEqual(['a-1', false]);
  });
  it('20回分まで', async () => {
    const c = await open(40);
    c.limits.limits.set('d', { n: 40 }).catch(() => {});
    c.screen.restart();
    for (let i = 0; i < 25; i++) c.grade.gradeCard(2);
    let n = 0;
    while (c.grade.canUndo() && n < 99) {
      c.grade.undoLast();
      n++;
    }
    expect(n).toBe(20);
    expect(Object.keys(c.SRS)).toHaveLength(5);
  });
  it('clearUndo：戻れなくなる（日が変わった・別の人の控えに入れかえたとき）', async () => {
    const c = await open();
    c.grade.gradeCard(2);
    c.grade.clearUndo();
    expect(c.grade.canUndo()).toBe(false);
    c.grade.undoLast();
    expect(c.SRS['a-0']).toBeDefined();
  });
  it('取り消した記録は、アカウントに残っていても取り込まない。あとで解いた分は取り込む', async () => {
    const c = await open();
    c.grade.gradeCard(2);
    const bad = { ...c.SRS['a-0'] };
    c.grade.undoLast();
    expect(c.records.mergeCards({ 'a-0': bad })).toBe(false);
    expect(c.SRS['a-0']).toBeUndefined();
    vi.setSystemTime(NOW + DAY);
    expect(c.records.mergeCards({ 'a-0': { ...bad, last: NOW + 1 } })).toBe(true);
    expect(c.SRS['a-0'].last).toBe(NOW + 1);
  });
});
