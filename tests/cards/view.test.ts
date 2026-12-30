// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { PageDef } from '../../src/cards/types';
import { at, cards, closeCards, deck, openCards } from './harness';

// 開き直しても続きから（src/cards/view.ts）と、デッキを読み込んだあと（src/cards/app.ts の decksLoaded）
afterEach(closeCards);
const NOW = at(12, 20, 20);
const sec = (i: number) => ({ sec: 'S' + (i % 2) });
const decks = () => [deck('d', cards('a', 6, sec)), deck('e', cards('b', 6, sec)), deck('h', cards('h', 2))];
const open = (now = NOW, def: Partial<PageDef> = {}, ds = decks()) => openCards({ decks: ds, now, def });
type Page = Awaited<ReturnType<typeof open>>;
const screen = (c: Page) => [c.st.deckKey, c.st.mode, c.st.allPos, c.SEC.e ?? [], c.today.curCard()?.id];

describe('開き直しても続きから', () => {
  /** デッキ e・全カード・区分 S1・2枚目まで進める */
  const go = async () => {
    const c = await open();
    c.st.deckKey = 'e';
    c.SEC.e = ['S1'];
    c.screen.setMode('all');
    c.key('ArrowRight');
    return c;
  };
  it('デッキ・出し方・絞り込み・位置に戻る。学習の記録には書かない', async () => {
    const c = await go();
    expect(screen(c)).toEqual(['e', 'all', 1, ['S1'], 'b-3']);
    expect(localStorage.getItem('x-cards-v1')).toBeNull();
    expect(screen(await open(NOW + 60_000))).toEqual(['e', 'all', 1, ['S1'], 'b-3']);
  });
  it('学習日が変わったら（朝4時）、いつもの始まり方', async () => {
    await go();
    expect(screen(await open(at(12, 21, 3, 59)))[0]).toBe('e');
    expect(screen(await open(at(12, 21, 4)))).toEqual(['d', 'due', 0, [], 'a-0']);
  });
  it('一覧・今日の復習に戻るとき', async () => {
    const c = await go();
    c.screen.setMode('list');
    const l = await open();
    expect(l.st.mode).toBe('list');
    expect(l.$('#list').hidden).toBe(false);
    l.screen.setMode('due');
    expect(screen(await open())).toEqual(['e', 'due', 1, ['S1'], 'b-1']);
  });
  it('位置がカードの数より大きければ、範囲の中に', async () => {
    const c = await go();
    c.st.allPos = 2;
    c.screen.render();
    const few = decks();
    few[1].cards = few[1].cards.slice(0, 4);   // S1 は2枚
    expect(screen(await open(NOW, {}, few))[2]).toBe(0);
  });
  it('覚えたあとに隠したデッキには戻らない。なくなったデッキなら、はじめのデッキ', async () => {
    await go();
    expect(screen(await open(NOW, { hidden: (d) => d.key === 'e' }))[0]).toBe('d');
    await go();
    expect(screen(await open(NOW, {}, [decks()[0]]))[0]).toBe('d');
  });
  it('こわれた値・違う形は使わない', async () => {
    const { viewSave } = await import('../../src/lib/cardCore');
    await open();
    viewSave('x-cards-view', { deckKey: 'e', mode: 'ない', allPos: 'x', f: { SEC: { e: 'S1', d: [1] }, IMP: null } });
    expect(screen(await open())).toEqual(['e', 'due', 0, [], 'b-0']);
    for (const allPos of [1.5, -9, NaN]) {
      viewSave('x-cards-view', { deckKey: 'e', mode: 'all', allPos, f: {} });
      expect(screen(await open())).toEqual(['e', 'all', 0, [], 'b-0']);
    }
    viewSave('x-cards-view', { deckKey: 'e', mode: 'all', allPos: 1, f: null });
    expect(screen(await open())).toEqual(['e', 'all', 1, [], 'b-1']);
    sessionStorage.setItem('x-cards-view', '{');
    expect(screen(await open())[0]).toBe('d');
  });
});

describe('decksLoaded（デッキを何回かに分けて読み込むページ）', () => {
  const late = async (def: Partial<PageDef> = {}) => {
    const ds = [deck('d', cards('a', 3))];
    const c = await openCards({ decks: ds, now: NOW, def });
    return { ...c, add: () => {
      ds.push(deck('e', cards('b', 3)));
      c.app.decksLoaded();
    } };
  };
  it('はじめは、カードのある・隠していないデッキを選ぶ', async () => {
    const c = await open(NOW, { hidden: (d) => d.key === 'd' }, [deck('d', cards('a', 1)), deck('z', []), deck('e', cards('b', 1))]);
    expect(c.st.deckKey).toBe('e');
    expect((await open(NOW, {}, [deck('z', [])])).st.deckKey).toBe('z');
    expect((await open(NOW, {}, [])).st.deckKey).toBe('');
  });
  it('どのデッキも読み込めなければ、そう書き、場所を空けていたデッキも「読み込み失敗」にする', async () => {
    let bad = false;
    const c = await openCards({ decks: [], now: NOW, def: { rows: () => [{ label: '英単語', items: [{ wait: '鉄壁', bad }] }] } });
    bad = true;
    c.app.decksLoaded();
    expect(c.text$('#decks')).toContain('英単語鉄壁読み込み失敗');
    expect(c.text$('#card')).toBe('カードを読み込めませんでした。ページを開き直してください。');
  });
  it('あとから読み込んだデッキにも戻る。それまでの画面は覚え直さない', async () => {
    const c = await late();
    c.add();
    c.st.deckKey = 'e';
    c.screen.setMode('all');
    const d = await late();
    expect([d.st.deckKey, d.st.mode]).toEqual(['d', 'due']);
    d.screen.render();
    const again = await late();   // 読み込み終わる前に閉じて、もう一度開いた
    again.add();
    expect([again.st.deckKey, again.st.mode]).toEqual(['e', 'all']);
  });
  it.each(['pointerdown', 'keydown'])('待っているあいだに画面を触ったら（%s）、もう戻さない', async (type) => {
    const c = await late();
    c.add();
    c.st.deckKey = 'e';
    c.screen.restart();
    const d = await late();
    document.dispatchEvent(new Event(type));
    d.add();
    expect(d.st.deckKey).toBe('d');
  });
  it('答えを出しているとき・解いている途中・一覧では、今の画面のまま。上の列だけ増える', async () => {
    const c = await late();
    c.key('w');
    c.add();
    expect([c.st.flipped, c.today.curCard()?.id, document.querySelectorAll('.deck').length]).toEqual([true, 'a-0', 2]);
    const d = await late();
    d.grade.gradeCard(2);
    d.grade.gradeCard(0);
    const queue = d.st.queue.slice();
    d.add();
    expect([d.st.queue, d.st.qpos]).toEqual([queue, 2]);
    const l = await late();
    l.screen.setMode('list');
    const box = l.$('#list').firstElementChild;
    l.add();
    expect(l.$('#list').firstElementChild).toBe(box);
  });
  it('記録を直したら（fixRecs）、保存する', async () => {
    const c = await openCards({ decks: [deck('d', [{ id: 'n', old: 'o', q: '', a: '' }])], now: NOW, loaded: false, srs: { o: { due: at(12, 30, 4), iv: 9, ef: 2.5, reps: 2, lapses: 0, last: 1 } }, def: { fixRecs: () => c.records.inheritOld() } });
    c.app.decksLoaded();
    expect(c.disk().n.iv).toBe(9);
  });
});

describe('端末に覚える値（readLocal・writeLocal）', () => {
  it('読めない・形が違う・使えないときは空。書けなくても止まらない', async () => {
    const { app } = await open();
    app.writeLocal('k', { a: 1 });
    expect(app.readLocal('k')).toEqual({ a: 1 });
    for (const bad of ['{', 'null', '3']) {
      localStorage.setItem('k', bad);
      expect(app.readLocal('k')).toEqual({});
    }
    expect(app.readLocal('ない')).toEqual({});
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(() => app.writeLocal('k', loop)).not.toThrow();
  });
});
