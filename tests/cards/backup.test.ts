// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rec } from '../../src/cards/types';
import { PAGES, at, cards, closeCards, connectTo, deck, openCards, rec, wait, type FakeAccount } from './harness';

// 記録の書き出し・取り込み（src/cards/backup.ts。利用者の要望・2026-12-21）。何度取り込んでも、今の記録は消えない
afterEach(closeCards);
const NOW = at(12, 20, 20), T = at(12, 18, 12);
const file = (app: string, recs: Record<string, unknown>) => JSON.stringify({ app, v: 1, exported: T, cards: recs });
const r = (last: number, more: Partial<Rec> = {}) => rec({ last, due: at(12, 30, 4), iv: 3, ...more });
const open = async (o: { srs?: Record<string, Rec>; app?: string; account?: boolean } = {}) => {
  const acc = o.account === false ? null : connectTo('u1');
  const c = await openCards({ decks: [deck('d', cards('a', 5))], now: NOW, srs: o.srs, def: { app: o.app ?? 'kobun330-cards' } });
  if (acc) {
    c.app.connect();
    await wait();
  }
  const paste = async (text: string) => {
    c.$<HTMLTextAreaElement>('#recInTx').value = text;
    c.$('#recInGo').click();
    await wait(1000);
  };
  return { ...c, acc: acc as FakeAccount, paste, msg: () => c.text$('#recInMsg') };
};

/** ファイルの欄で、text を読むファイルを選ぶ（null なら選ばずに閉じる）。そのあと、同じファイルをもう一度選べるように欄が空に戻るかも見る */
const picker = (input: HTMLInputElement) => async (text: (() => Promise<string>) | null) => {
  let value = 'C:\\fakepath\\x.json';
  Object.defineProperty(input, 'value', { configurable: true, get: () => value, set: (v: string) => (value = v) });
  Object.defineProperty(input, 'files', { configurable: true, value: text ? [{ text }] : [] });
  input.dispatchEvent(new Event('change'));
  await wait(1000);
  expect(value).toBe('');
};

describe('書き出し', () => {
  it('今の記録の全部。取り込むと同じ記録に戻る', async () => {
    const srs = { a: r(T, { fx: 1 }), 'a~s0': r(T - 5), 昔のカード: r(3) };
    const c = await open({ srs });
    c.$('#exp').click();
    expect(c.$('#expBox').hidden).toBe(false);
    const text = c.$<HTMLTextAreaElement>('#expTx').value;
    expect(JSON.parse(text)).toEqual({ app: 'kobun330-cards', v: 1, exported: NOW, cards: srs });
    expect(c.backup.exportText()).toBe(text);
    closeCards();
    const d = await open();
    await d.paste(text);
    expect(d.SRS).toEqual(srs);
    expect(d.msg()).toBe('3件の記録を読み、3件を取り込みました');
  });
  it('コピー（できなければ文字を選ぶ）・ファイルで保存・もう一度押すと閉じる', async () => {
    const c = await open({ srs: { a: r(T) } });
    const write = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    const text = c.$<HTMLTextAreaElement>('#expTx'), selected = () => document.activeElement === text && text.selectionStart === 0 && text.selectionEnd === text.value.length;
    c.$('#exp').click();
    expect([selected(), JSON.parse(text.value)]).toEqual([true, expect.objectContaining({ cards: { a: r(T) } })]);
    c.$('#expCopy').click();
    await wait();
    expect(write).toHaveBeenCalledWith(c.$<HTMLTextAreaElement>('#expTx').value);
    expect(c.text$('#expMsg')).toBe('コピーしました');
    write.mockRejectedValue(new Error());
    text.blur();
    text.setSelectionRange(0, 0);
    c.$('#expCopy').click();
    await wait();
    expect([selected(), c.text$('#expMsg')]).toEqual([true, expect.stringContaining('コピーできなかったので')]);
    let saved = '', body: Blob | null = null;
    URL.createObjectURL = (b) => {
      body = b as Blob;
      return 'blob:x';
    };
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved = [this.isConnected, this.getAttribute('href'), this.download].join();
    });
    c.$('#expSave').click();
    expect(saved).toBe('true,blob:x,kobun330-records-20261220.json');
    const content = async () => JSON.parse(await (body as unknown as Blob).text()) as { cards: Record<string, Rec> };
    expect((await content()).cards).toEqual({ a: r(T) });
    c.$<HTMLTextAreaElement>('#expTx').value = '';   // 欄を空にしてしまっても、空のファイルにはしない
    c.$('#expSave').click();
    expect((await content()).cards).toEqual({ a: r(T) });
    text.blur();
    c.$('#exp').click();
    expect([c.$('#expBox').hidden, selected()]).toEqual([true, false]);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
  });
});

describe('控えを読む（parseBackup・readBackup）', () => {
  it('前後の空白・BOM があっても読む。途中までしかない文字・ほかの文字は読まない', async () => {
    const { backup } = await open();
    const { parseBackup, readBackup } = backup;
    const full = file('kobun330-cards', { a: r(T), b: r(T) });
    expect(readBackup(parseBackup('\uFEFF  \n' + full + '\n '))).toMatchObject({ total: 2 });
    for (const bad of [full.slice(0, -20), 'こんにちは', '[1,2]', '', 'null', JSON.stringify({ cards: { a: r(T) } }), JSON.stringify({ app: 'kobun330-cards' }), JSON.stringify({ app: 'kobun330-cards', cards: [] }), file('toString', {})])
      expect(readBackup(parseBackup(bad)), bad).toEqual({ err: expect.stringMatching(/^書き出した記録ではありません/) as string });
  });
  it('ほかのページの記録は、どのページのものかを知らせる', async () => {
    const { backup } = await open();
    expect(backup.readBackup(JSON.parse(file('chiri-cards', {})))).toEqual({ err: 'これは地理の記録です。地理のページで取り込んでください' });
    const names = PAGES.filter((p) => p !== 'kobun330').map((p) => (backup.readBackup(JSON.parse(file(p + '-cards', {}))) as { err: string }).err.replace(/^これは(.*)の記録です.*$/, '$1'));
    expect(names).toEqual(['和文英訳・英熟語・英単語', '地理', '一問一答']);
  });
  it('形の違う記録と __proto__ は読まない。last のない古い記録は読む', async () => {
    const { backup } = await open();
    const text = '{"app":"kobun330-cards","cards":{"ok":' + JSON.stringify(r(T)) + ',"old":{"due":5},"nodue":{"last":1},"str":{"due":"1"},"badlast":{"due":1,"last":"x"},"nul":null,"arr":[1],"num":3,"__proto__":{"due":1}}}';
    const got = backup.readBackup(backup.parseBackup(text)) as { cards: Record<string, Rec>; total: number };
    expect([Object.keys(got.cards), got.total]).toEqual([['ok', 'old'], 2]);
    expect(Object.getPrototypeOf(got.cards)).toBe(Object.prototype);
  });
});

describe('取り込み', () => {
  it('カードごとに新しいほうを残し、端末とアカウントに保存する。何度取り込んでも同じ', async () => {
    const c = await open({ srs: { a: r(T), b: r(T), c: r(T) } });
    const text = file('kobun330-cards', { a: r(T + 1000), b: r(T - 1000), c: r(T, { iv: 9 }), d: r(T - 5000) });
    await c.paste(text);
    expect(Object.fromEntries(Object.entries(c.SRS).map(([k, x]) => [k, x.last]))).toEqual({ a: T + 1000, b: T, c: T, d: T - 5000 });
    expect(c.msg()).toBe('4件の記録を読み、2件を取り込みました');
    expect(c.$<HTMLTextAreaElement>('#recInTx').value).toBe('');
    expect(Object.keys(JSON.parse(localStorage.getItem('kobun330-cards-v1') ?? '') as object)).toHaveLength(4);
    expect(c.records.hasUnsent()).toBe(false);
    const wrote = c.acc.wrote.length;
    await c.paste(text);
    expect(c.msg()).toBe('4件の記録を読み、今の記録のほうが新しいので、変えたところはありません');
    expect(c.acc.wrote).toHaveLength(wrote);
  });
  it('取り込んだ記録の夜0時の復習日も、朝4時に置き直す。今日の枚数もすぐ変わる', async () => {
    const c = await open({ srs: { z: r(T) } });
    expect(c.st.queue).toHaveLength(5);
    await c.paste(file('kobun330-cards', { 'a-0': r(T, { due: at(12, 25, 0) }) }));
    expect(c.SRS['a-0'].due).toBe(at(12, 25, 4));
    expect(c.st.queue).toHaveLength(4);
  });
  it('取り込むと、勉強ホームの今日の残りも変わる', async () => {
    const c = await open({ srs: { z: r(T) } });
    const left = () => (c.acc.docs.get('x-today') as { decks: { d: { left: number } } }).decks.d.left;
    await wait(3_000);
    expect(left()).toBe(5);
    await wait(60_000);
    await c.paste(file('kobun330-cards', { 'a-0': r(T) }));
    await wait(3_000);
    expect(left()).toBe(4);
  });
  it('続けて2回押しても1回だけ取り込む。途中で止まったら知らせて、もう一度押せる', async () => {
    const c = await open();
    c.$<HTMLTextAreaElement>('#recInTx').value = file('kobun330-cards', { a: r(T) });
    c.$('#recInGo').click();
    expect(c.msg()).toBe('取り込んでいます…');
    c.$('#recInGo').click();
    await wait(1000);
    expect(c.msg()).toBe('1件の記録を読み、1件を取り込みました');
    c.mod.page.fixRecs = () => {
      throw new Error();
    };
    await c.paste(file('kobun330-cards', { b: r(T) }));
    expect(c.msg()).toBe('取り込めませんでした。ページを開き直して、もう一度取り込んでください');
    c.mod.page.fixRecs = () => false;
    await c.paste(file('kobun330-cards', { b: r(T), c: r(T) }));
    expect(c.msg()).toBe('2件の記録を読み、1件を取り込みました');
  });
  it('ファイルを選んでも取り込める。読めないファイルは知らせる', async () => {
    const c = await open();
    const pick = picker(c.$('#recInFile')), input = c.$('#recInFile');
    const opened = vi.spyOn(input, 'click').mockImplementation(() => {});
    c.$('#recInPick').click();
    expect(opened).toHaveBeenCalled();
    await pick(async () => file('kobun330-cards', { a: r(T), b: r(T) }));
    expect(c.msg()).toBe('2件の記録を読み、2件を取り込みました');
    await pick(() => Promise.reject(new Error()));
    expect(c.msg()).toBe('ファイルを読めませんでした。もう一度選んでください');
    await pick(null);   // 選ぶのをやめた
    expect(c.msg()).toBe('ファイルを読めませんでした。もう一度選んでください');
  });
  it('空欄・ほかの文字・記録が1件もない控えは取り込まず、理由を出す', async () => {
    const c = await open({ srs: { a: r(T) } });
    const sent = () => c.acc.wrote.filter((n) => n.startsWith('x-srs')).length, wrote = sent();
    await c.paste('  ');
    expect(c.msg()).toMatch(/^書き出した記録の文字を貼り付けるか/);
    await c.paste('x');
    expect(c.msg()).toMatch(/^書き出した記録ではありません/);
    await c.paste(file('kobun330-cards', {}));
    expect(c.msg()).toBe('この控えには、まだ記録が1件も入っていません');
    expect(Object.keys(c.SRS)).toEqual(['a']);
    expect(sent()).toBe(wrote);
  });
  it('アカウントにつながる前・送れないとき・端末もいっぱいのときの知らせ', async () => {
    const off = await open({ account: false });
    await off.paste(file('kobun330-cards', { a: r(T) }));
    expect(off.msg()).toBe('1件の記録を読み、1件を取り込みました。アカウントには、つながったときに保存します');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await off.paste(file('kobun330-cards', { b: r(T) }));
    expect(off.msg()).toContain('この端末の保存がいっぱいで、まだ保存できていません');
    closeCards();
    const bad = await open();
    bad.acc.offline(true);
    await bad.paste(file('kobun330-cards', { a: r(T) }));
    expect(bad.msg()).toBe('1件の記録を読み、1件を取り込みました。アカウントにはまだ保存できていません。つながったら自動で送ります');
    bad.acc.offline(false);
    await wait(60_000);
    expect(bad.records.hasUnsent()).toBe(false);
  });
  it('取り込みの欄を開け閉めする', async () => {
    const c = await open();
    const box = c.$('#recInBox'), seen = vi.spyOn(box, 'scrollIntoView');
    expect(box.hidden).toBe(true);
    c.$('#recIn').click();
    expect([box.hidden, seen.mock.calls.length]).toEqual([false, 1]);
    await c.paste('x');
    c.$('#recIn').click();
    expect([box.hidden, seen.mock.calls.length]).toEqual([true, 1]);
    c.$('#recIn').click();
    expect([box.hidden, c.msg()]).toEqual([false, '']);   // 前の知らせは残さない
  });
});

describe('前のアーティファクト版の記録（openMigration）', () => {
  const mark = () => {
    const set = vi.fn(async () => {});
    return { doc: { set, get: async () => ({ exists: false, data: () => null }), merge: async () => {} }, set };
  };
  it('預かった記録（pending）があれば欄を出して取り込み、印を付けて、6秒後に閉じる', async () => {
    const c = await open({ app: 'chiri-cards' }), m = mark();
    c.backup.openMigration(m.doc, JSON.parse(file('chiri-cards', { a: r(T) })));
    expect(c.$('#mig').hidden).toBe(false);
    await wait(1000);
    expect(c.text$('#migMsg')).toBe('1件の記録を読み、1件を取り込みました');
    expect(m.set).toHaveBeenCalledWith({ at: expect.any(Number) as number, n: 1 });
    await wait(6_000);
    expect(c.$('#mig').hidden).toBe(true);
  });
  it('ファイルを選んでも取り込める。読めない・選ばなかったとき', async () => {
    const c = await open({ app: 'chiri-cards' }), m = mark();
    c.$('#migTx').remove();   // 英語の欄：貼り付けはなく、ファイルだけ
    c.$('#mig').insertAdjacentHTML('beforeend', '<input type="file" id="migFile">');
    const pick = picker(c.$('#migFile'));
    c.backup.openMigration(m.doc, null);
    await pick(() => Promise.reject(new Error()));
    expect(c.text$('#migMsg')).toBe('ファイルを読めませんでした。もう一度選んでください');
    await pick(null);
    expect([c.text$('#migMsg'), m.set.mock.calls.length]).toEqual(['ファイルを読めませんでした。もう一度選んでください', 0]);
    await pick(async () => file('chiri-cards', { a: r(T) }));
    expect([c.text$('#migMsg'), m.set.mock.calls.length]).toEqual(['1件の記録を読み、1件を取り込みました', 1]);
  });
  it('貼り付けた文字で取り込む。アカウントに送れなければ印を付けない。記録が0件なら「カードを読み込みました」', async () => {
    const c = await open({ app: 'chiri-cards' }), m = mark();
    c.backup.openMigration(m.doc, null);
    expect(c.$('#mig').hidden).toBe(true);
    c.acc.offline(true);
    const go = async (text: string) => {
      c.$<HTMLTextAreaElement>('#migTx').value = text;
      c.$('#migGo').click();
      await wait(1000);
    };
    await go(file('chiri-cards', { a: r(T) }));
    expect(m.set).not.toHaveBeenCalled();
    await go('x');
    expect(c.text$('#migMsg')).toMatch(/^書き出した記録ではありません/);
    expect(c.$<HTMLTextAreaElement>('#migTx').value).toBe('');
    c.acc.offline(false);
    await go(file('chiri-cards', {}));
    expect(c.text$('#migMsg')).toBe('カードを読み込みました');
    expect(m.set).toHaveBeenCalledWith({ at: expect.any(Number) as number, n: 0 });
  });
});
