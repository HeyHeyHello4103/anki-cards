// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageDef, Rec } from '../../src/cards/types';
import { DAY, at, cards, closeCards, connectTo, deck, openCards, rec, visible, wait } from './harness';

// 押したとき・キー・画面を離れたとき・戻ったとき（src/cards/input.ts）
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const open = (def: Partial<PageDef> = {}, srs: Record<string, Rec> = {}, n = 4) =>
  openCards({ decks: [deck('d', cards('a', n)), deck('s', [{ id: 'm', q: 'q', a: 'a', ss: ['1', '2'] }, { id: 'm2', q: 'q', a: 'a' }])], now: NOW, srs, def });
type Page = Awaited<ReturnType<typeof open>>;
const seen = (c: Page) => [c.today.curCard()?.id, c.st.flipped];

describe('カードとボタン', () => {
  it('カードを押す・W・スペース・Enter で答えが出て、もう一度（Enter 以外）で隠れる', async () => {
    const c = await open();
    const card = c.$('#card');
    for (const on of [() => card.click(), () => c.key('w'), () => c.key('W', { code: 'KeyW' })]) {
      on();
      expect(seen(c)).toEqual(['a-0', true]);
      expect(c.$('.fcans').hidden).toBe(false);
      expect(c.$('#grade').hidden).toBe(false);
      on();
      expect(seen(c)).toEqual(['a-0', false]);
    }
    card.focus();
    expect(c.key(' ').defaultPrevented).toBe(true);   // ページが下へ動かない
    expect(c.st.flipped).toBe(true);
    c.key(' ');
    c.key('Enter');
    expect(c.st.flipped).toBe(true);
  });
  it('評価のボタン・A・S・D・1・2・3・Enter：答えを出しているときだけ', async () => {
    for (const [on, g] of [['a', 0], ['s', 1], ['d', 2], ['1', 0], ['2', 1], ['3', 2], ['Enter', 2]] as const) {
      const c = await open();
      if (on !== 'Enter') {
        c.key(on);
        expect(c.SRS).toEqual({});
      }
      c.$('#card').click();
      c.key(on);
      expect(c.SRS['a-0'].g).toBe(g);
      closeCards();
    }
    const c = await open();
    c.$('#card').click();
    c.key('4');
    expect(c.SRS).toEqual({});
    c.$('[data-g="1"]').click();
    expect(c.SRS['a-0'].g).toBe(1);
    expect(seen(c)).toEqual(['a-1', false]);
  });
  it('全カード：A・D（答えを隠しているとき）と ← →・ボタンで前後。はじめと最後はつながる', async () => {
    const c = await open();
    c.$('#mAll').click();
    const pos = () => c.text$('#count');
    c.key('d');
    c.key('ArrowRight');
    expect(pos()).toBe('3 / 4');
    c.key('a');
    c.$('#prev').click();
    c.key('ArrowLeft');
    expect(pos()).toBe('4 / 4');
    c.$('#next').click();
    expect(pos()).toBe('1 / 4');
    c.key('s');
    expect(pos()).toBe('1 / 4');
    c.key('w');
    c.key('ArrowRight');
    expect(seen(c)).toEqual(['a-1', false]);
    c.$('#mDue').click();
    c.key('ArrowRight');
    expect(seen(c)).toEqual(['a-0', false]);   // 今日の復習では動かない
  });
  it('全カードで1枚もないときの前後は、何もしない', async () => {
    const c = await open({}, {}, 1);
    c.$('#mAll').click();
    c.STA.d = ['solid'];
    c.screen.restart();
    c.key('ArrowRight');
    c.key('d');
    expect(c.st.allPos).toBe(0);
  });
  it('意味が2つ以上：→ は全部つけたあとだけ「記録して次へ」。数字はその番号の印', async () => {
    const c = await open();
    c.st.deckKey = 's';
    c.screen.setMode('all');
    c.key('w');
    c.key('ArrowRight');
    expect(seen(c)).toEqual(['m', true]);
    c.key('2');
    c.key('2');
    expect([...c.st.sense!.x]).toEqual([1]);
    c.key('Enter');
    c.key('ArrowRight');
    expect(c.SRS['m~s1'].g).toBe(0);
    expect(seen(c)).toEqual(['m2', false]);
    c.key('ArrowLeft');
    c.key('w');
    c.key('ArrowLeft');   // 答えの面でも ← は前のカードへ
    expect(seen(c)).toEqual(['m2', false]);
  });
  it('意味の行に合ったままのスペースでは、答えを隠さない', async () => {
    const c = await open();
    c.st.deckKey = 's';
    c.screen.restart();
    c.key('w');
    const row = c.$('.sn[data-i="0"]');
    row.focus();
    c.key(' ');
    expect(c.st.flipped).toBe(true);
  });
  it('Backspace・Delete：答えの面では答えを隠す、問題の面では前の評価を取り消す。戻るものがなければブラウザに任せる', async () => {
    const c = await open();
    expect(c.key('Backspace').defaultPrevented).toBe(false);
    c.key('w');
    expect(c.key('Delete').defaultPrevented).toBe(true);
    expect(seen(c)).toEqual(['a-0', false]);
    c.key('w');
    c.key('d');
    c.key('Backspace');
    expect(seen(c)).toEqual(['a-0', true]);
    expect(c.SRS).toEqual({});
  });
  it('今日の分を終えた画面でも、Backspace で最後のカードに戻れる', async () => {
    const c = await open({}, {}, 1);
    c.key('w');
    c.key('d');
    expect(c.text$('#card')).toContain('今日の復習は終わりました');
    expect(c.key('Enter').defaultPrevented).toBe(false);
    c.key('Backspace');
    expect(seen(c)).toEqual(['a-0', true]);
  });
});

describe('キーを受け取らないとき', () => {
  it('Ctrl・⌘・Alt と一緒・文字の変換中は何もしない（タブの切りかえなどと重ならない）', async () => {
    const c = await open();
    c.key('w');
    for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
      for (const k of ['1', '3', 'a', 'd', 'f', 'w', 'Enter', 'Backspace', 'ArrowRight']) expect(c.key(k, more).defaultPrevented, k).toBe(false);
    }
    expect(seen(c)).toEqual(['a-0', true]);
    expect(c.SRS).toEqual({});
  });
  it('入力欄（検索・書き出しの欄など）では何もしない', async () => {
    const c = await open();
    c.key('w');
    for (const id of ['#q', '#recInTx', '#expTx']) {
      c.$('#lsearch').hidden = c.$('#recInBox').hidden = c.$('#expBox').hidden = false;
      c.$(id).focus();
      for (const k of ['1', 'd', 'Backspace', 'Enter']) expect(c.key(k).defaultPrevented).toBe(false);
    }
    expect(c.SRS).toEqual({});
  });
  it('押しっぱなしでは、評価・答えの出し隠し・1つ戻るを続けない', async () => {
    const c = await open();
    for (const k of ['w', 'd', 'Enter', 'f']) expect(c.key(k, { repeat: true }).defaultPrevented).toBe(true);
    expect(seen(c)).toEqual(['a-0', false]);
    c.key('w');
    for (const k of ['w', 'd', 'Enter', 'f', 'Backspace']) c.key(k, { repeat: true });
    expect(seen(c)).toEqual(['a-0', true]);
    expect(c.SRS).toEqual({});
  });
  it('Enter：ボタンに合っていてもカードを進める。リンク・記録の欄では、ふだんの Enter のまま', async () => {
    const c = await open();
    c.$('#mDue').focus();
    expect(c.key('Enter').defaultPrevented).toBe(true);
    expect(c.st.flipped).toBe(true);
    c.$('#recInBox').hidden = false;
    for (const id of ['#recInGo', 'a.home']) {
      c.$(id).focus();
      expect(c.key('Enter').defaultPrevented).toBe(false);
    }
    expect(c.SRS).toEqual({});
  });
  it('一覧では、どのキーもカードに効かない', async () => {
    const c = await open();
    c.$('#mList').click();
    for (const k of ['w', 'd', 'a', 'f', 'Enter', 'Backspace', '1', 'ArrowRight']) expect(c.key(k).defaultPrevented).toBe(false);
    expect(c.SRS).toEqual({});
  });
  it('窓（上限設定など）を開いているあいだのキーは、後ろのカードに効かない', async () => {
    const c = await open();
    c.key('w');
    c.$('#limBtn').click();
    c.$('dialog.lim').dispatchEvent(new KeyboardEvent('keydown', { key: 'd', code: 'KeyD', bubbles: true, cancelable: true }));
    expect(c.SRS).toEqual({});
  });
});

describe('画面を離れたとき・戻ったとき・日が変わったとき', () => {
  it('開いたまま朝4時をまたぐと、30秒以内に新しい日の復習になる。前の日の分には戻れない', async () => {
    const c = await open();
    for (let i = 0; i < 4; i++) c.grade.gradeCard(1);   // 翌日にもう一度
    expect(c.text$('#card')).toContain('今日の復習は終わりました');
    vi.setSystemTime(at(12, 21, 3, 59));
    await wait(30_000);
    expect(c.text$('#card')).toContain('今日の復習は終わりました');
    vi.setSystemTime(at(12, 21, 4));
    await wait(30_000);
    expect(c.st.queue).toHaveLength(4);
    expect(c.text$('#count')).toBe('残り4枚');
    expect(c.grade.canUndo()).toBe(false);
  });
  it('答えを出しているときは、評価したあとに作り直す（見ているカードが急に変わらない）', async () => {
    const c = await open({}, { 'a-3': rec({ due: TODAY + DAY, iv: 1 }) });
    c.key('w');
    vi.setSystemTime(at(12, 21, 4));
    await wait(30_000);
    expect(seen(c)).toEqual(['a-0', true]);
    c.key('d');
    expect(c.SRS['a-0'].g).toBe(2);
    expect(c.today.curCard()?.id).toBe('a-3');   // 新しい日の復習のはじめ
  });
  it('一覧を見ているときは、上の列の枚数だけ変える。隠れているあいだは何もせず、戻ったときに', async () => {
    const c = await open({}, { 'a-3': rec({ due: TODAY + DAY, iv: 1 }) });
    c.$('#mList').click();
    const box = c.$('#list').firstElementChild;
    const today = () => document.querySelector('.deck .dc:last-child')?.textContent;
    expect(today()).toBe('今日 3');
    visible('hidden');
    vi.setSystemTime(at(12, 21, 4));
    await wait(60_000);
    expect(today()).toBe('今日 3');
    visible('visible');
    expect(today()).toBe('今日 4');
    expect(c.$('#list').firstElementChild).toBe(box);
  });
  it('離れるときには、今日の残りもすぐ知らせる。隠れたときは、日が変わっていても作り直さない', async () => {
    const acc = connectTo('u1');
    const c = await open();
    c.app.connect();
    await wait(3_000);
    const left = () => (acc.docs.get('x-today') as { decks: { d: { left: number } } }).decks.d.left;
    c.grade.gradeCard(2);
    visible('hidden');
    await wait();
    expect(left()).toBe(3);
    visible('visible');
    c.grade.gradeCard(2);
    window.dispatchEvent(new Event('pagehide'));
    await wait();
    expect([left(), c.records.hasUnsent()]).toEqual([2, false]);
    const queue = c.st.queue;
    vi.setSystemTime(TODAY + DAY + 1000);
    visible('hidden');
    expect(c.st.queue).toBe(queue);
    window.dispatchEvent(new Event('pageshow'));   // 前の画面を残したまま戻ってきたとき（Safari の「戻る」など）
    expect(c.st.queue).not.toBe(queue);
  });
  it('戻ってきたら、送れなかった分をすぐ送り直し、今日の残りも知らせる', async () => {
    const acc = connectTo('u1');
    const c = await open();
    c.app.connect();
    await wait(3_000);
    c.grade.gradeCard(2);
    acc.offline(true);
    visible('hidden');
    await wait();
    acc.offline(false);
    expect(c.records.hasUnsent()).toBe(true);
    visible('visible');
    await wait();
    expect(c.records.hasUnsent()).toBe(false);
    visible('hidden');
    await wait(60_000);
    acc.wrote.length = 0;
    c.SRS['a-2'] = rec({ due: TODAY + 5 * DAY, iv: 5 });   // 隠れているあいだに、別の端末の分が入った
    visible('visible');
    await wait(3_000);
    expect(acc.wrote).toContain('x-today');
  });
  it('画面を離れるとき、まだ送っていない分をアカウントに送る', async () => {
    const acc = connectTo('u1');
    const c = await open();
    c.app.connect();
    await wait();
    c.grade.gradeCard(2);
    await wait(1000);
    expect(acc.wrote.filter((n) => n.startsWith('x-srs'))).toEqual([]);
    visible('hidden');
    await wait();
    expect(acc.wrote.filter((n) => n.startsWith('x-srs'))).toHaveLength(1);
    acc.wrote.length = 0;
    visible('visible');
    window.dispatchEvent(new Event('pagehide'));
    await wait();
    expect(acc.wrote).toEqual([]);   // 送るものがなければ書かない
  });
  describe('ホームへ戻る（動きは全ページ共通の src/lib/homeLink.ts。ここは送ってから移るところ）', () => {
    const HOME = location.origin + '/anki-cards/';
    afterEach(() => history.replaceState(null, '', '/'));
    /** ページに「ホームへ戻る」の動きを付ける。作りもののページなので、移る代わりに記録する */
    const wireLink = async (c: Page) => {
      history.replaceState(null, '', '/anki-cards/chiri/');
      const hl = await import('../../src/lib/homeLink');
      const went: string[] = [];
      hl.move.open = (h) => void went.push(h);
      hl.move.back = () => void went.push('back');
      hl.wireHomeLinks();
      return { went, home: c.$('a.home') };
    };
    const solved = async () => {
      const acc = connectTo('u1'), c = await open();
      c.app.connect();
      await wait();
      c.grade.gradeCard(2);
      return { acc, c, ...(await wireLink(c)), srs: () => acc.wrote.filter((n) => n.startsWith('x-srs')).length };
    };
    it('まだ送っていない記録と、今日の残りを送ってから移る。戻ってきて解いたら、また送ってから', async () => {
      const { acc, c, went, home, srs } = await solved();
      for (const [n, left] of [[1, 3], [2, 2]]) {
        home.click();
        expect(went).toEqual([]);
        await wait();
        expect([went.splice(0), srs(), c.records.hasUnsent()]).toEqual([[HOME], n, false]);
        expect((acc.docs.get('x-today') as { decks: { d: { left: number } } }).decks.d.left).toBe(left);
        window.dispatchEvent(new Event('pageshow'));
        c.grade.gradeCard(2);
      }
    });
    it('送るものがなければ、押したその場で移る', async () => {
      const { c, went, home } = await solved();
      await c.records.sendAll();
      await c.report.report(true);
      home.click();
      expect(went).toEqual([HOME]);
    });
    it('送れなければ、1.5秒で移る（記録はこの端末に残る）。待っているあいだにもう一度押したら、すぐ移る', async () => {
      const { acc, c, went, home } = await solved();
      acc.hang();
      home.click();
      await wait(1_499);
      expect(went).toEqual([]);
      await wait(1);
      expect(went).toEqual([HOME]);
      expect([c.records.hasUnsent(), 'a-0' in c.disk()]).toEqual([true, true]);
      window.dispatchEvent(new Event('pageshow'));
      home.click();
      home.click();
      expect(went).toEqual([HOME, HOME]);
    });
    it('電波がないとき・ログインしていないときは、待たない。Ctrl など（別のタブで開く）は、ふつうのリンク', async () => {
      const { c, went, home, srs } = await solved();
      const plain: boolean[] = [];
      const stop = (e: Event) => {
        plain.push(!e.defaultPrevented);
        e.preventDefault();   // 作りもののページなので、ふつうのリンクの動きはここで止める
      };
      document.addEventListener('click', stop);
      for (const k of ['ctrlKey', 'metaKey', 'shiftKey']) home.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [k]: true }));
      document.removeEventListener('click', stop);
      expect([plain, went]).toEqual([[true, true, true], []]);
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      home.click();
      expect([went, srs()]).toEqual([[HOME], 0]);
      expect(c.records.hasUnsent()).toBe(true);
      closeCards();
      const off = await open();
      off.grade.gradeCard(2);
      const link = await wireLink(off);
      link.home.click();
      expect(link.went).toEqual([HOME]);
    });
  });
  it('同じページを開いているほかのタブで解いた分が、すぐ入る（知らせが来ない端末でも、戻ったときに）', async () => {
    const c = await open();
    const other = { ...c.disk(), 'a-0': rec({ due: TODAY + 7 * DAY, iv: 7, last: NOW }) };
    localStorage.setItem('x-cards-v1', JSON.stringify(other));
    window.dispatchEvent(new StorageEvent('storage', { key: 'ほか' }));
    expect(c.SRS['a-0']).toBeUndefined();
    window.dispatchEvent(new StorageEvent('storage', { key: 'x-cards-v1' }));
    expect(c.SRS['a-0'].iv).toBe(7);
    expect(c.today.curCard()?.id).toBe('a-1');
    localStorage.setItem('x-cards-v1', JSON.stringify({ ...other, 'a-1': rec({ due: TODAY + 7 * DAY, iv: 7, last: NOW }) }));
    visible('hidden');
    visible('visible');
    expect(c.today.curCard()?.id).toBe('a-2');
  });
});
