// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shardOf } from '../../src/lib/cardCore';
import type { Card, PageDef, Rec } from '../../src/cards/types';
import { DAY, HOUR, at, cards, closeCards, connectTo, deck, openCards, rec as anyRec, visible, wait } from './harness';

// 学習の記録の保存（src/cards/records.ts）と、アカウントへのつなぎ方（src/cards/account.ts）。
// 尾田さんとの約束「いかなるデータも絶対消えない」：どの場合も、ほかの端末・ほかのタブ・ほかの人の記録が消えないことを確かめる
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const N = 12;
/** 記録（書かなければ、復習はまだ先） */
const rec = (more: Partial<Rec> = {}) => anyRec({ due: TODAY + 9 * DAY, iv: 1, ...more });
type Docs = Map<string, Record<string, unknown>>;
type Recs = Record<string, Rec>;
const open = (srs?: Recs, def: Partial<PageDef> = {}, now = NOW, cs: Card[] = cards('a', N)) => openCards({ decks: [deck('d', cs)], now, srs, def });
/** ログインしたあとの、アカウントの記録の全部 */
const inAccount = (docs: Docs, pre = 'x-srs-'): Recs => Object.assign({}, ...[...docs].filter(([k]) => k.startsWith(pre)).map(([, d]) => d.cards)) as Recs;
/** 記録を、決まった文書に分けて入れる */
const account = (recs: Recs, n = 4, pre = 'x-srs-'): Docs => {
  const docs: Docs = new Map();
  for (const [k, r] of Object.entries(recs)) {
    const name = pre + shardOf(k, n);
    docs.set(name, { cards: { ...(docs.get(name)?.cards as object), [k]: r }, updated: 1 });
  }
  return docs;
};
const login = (uid: string) => localStorage.setItem('anki-home', JSON.stringify({ uid, email: 'x', name: 'x', isAdmin: false }));

describe('この端末の控え', () => {
  it('開くと控えを読み、記録があればすぐカードを出す。なければアカウントを待つ', async () => {
    const c = await openCards({ decks: [deck('d', cards('a', 2))], now: NOW, srs: { 'a-0': rec() }, loaded: false });
    expect([c.st.ready, Object.keys(c.SRS)]).toEqual([true, ['a-0']]);
    closeCards();
    expect((await openCards({ decks: [], now: NOW, loaded: false })).st.ready).toBe(false);
  });
  it('前の版が付けた夜0時の復習日を、同じ日の朝4時に置き直す', async () => {
    const c = await open({ 'a-0': rec({ due: at(12, 25, 0), iv: 5 }) });
    expect(c.SRS['a-0'].due).toBe(at(12, 25, 4));
  });
  it('書けないとき（いっぱい）は知らせて、すぐアカウントへ送る。書けるようになったら消える', async () => {
    const acc = connectTo('u1');
    const c = await open({ 'a-0': rec() });
    c.app.connect();
    await wait();
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    acc.wrote.length = 0;
    c.grade.gradeCard(2);
    await wait();
    expect(inAccount(acc.docs)['a-1'].last).toBe(NOW);
    expect(c.text$('#sync')).toBe('この端末の保存がいっぱいです。記録はアカウントに保存しています');
    acc.offline(true);
    c.grade.gradeCard(2);
    await wait();
    expect(c.text$('#sync')).toBe('この端末の保存がいっぱいで、記録を保存できていません。ページを閉じずに、電波のよい所でお待ちください');
    set.mockRestore();
    acc.offline(false);
    c.grade.gradeCard(2);
    await wait(30_000);
    expect(c.text$('#sync')).toBe('');
    expect(Object.keys(c.disk())).toHaveLength(4);
  });
  it('ログインしていない人の端末がいっぱいのときも知らせる', async () => {
    const c = await open({ z: rec() });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    c.grade.gradeCard(2);
    expect(c.text$('#sync')).toBe('この端末の保存がいっぱいで、記録を保存できていません。ページを閉じずに、電波のよい所でお待ちください');
    vi.restoreAllMocks();
    c.grade.gradeCard(2);
    expect(c.text$('#sync')).toBe('');
  });
  it('勉強ホームで確かめたログインの人の控えを、はじめから出す', async () => {
    const A = 'a'.repeat(28), B = 'b'.repeat(28);
    localStorage.setItem('x-cards-owner', JSON.stringify({ uid: A, at: 1 }));
    localStorage.setItem('x-cards-owner:' + B, JSON.stringify({ uid: B, at: 1 }));
    localStorage.setItem('x-cards-v1:' + B, JSON.stringify({ b: rec() }));
    login(B);
    expect(Object.keys((await open({ a: rec() })).SRS)).toEqual(['b']);
    login(A);
    expect(Object.keys((await open()).SRS)).toEqual(['a']);
  });
  it('1つ戻るで取り消したことは、開き直しても覚えている（アカウントの古い記録を取り込まない）。30日たった覚えは消す', async () => {
    const acc = connectTo('u1'), a = await open({ z: rec() });
    a.app.connect();
    await wait();
    a.grade.gradeCard(2);
    a.records.pushNow();
    await wait();
    a.grade.undoLast();
    acc.offline(true);
    localStorage.setItem('x-cards-undone', JSON.stringify({ ...(JSON.parse(localStorage.getItem('x-cards-undone') ?? '{}') as object), 昔: NOW - 31 * DAY }));
    const b = await open(undefined, {}, NOW + HOUR);
    expect(Object.keys(JSON.parse(localStorage.getItem('x-cards-undone') ?? '') as object)).toEqual(['a-0']);
    acc.offline(false);
    b.app.connect();
    await wait();
    expect(b.SRS['a-0']).toBeUndefined();
    expect(inAccount(acc.docs)['a-0']).toBeUndefined();
  });
  it('ほかのタブで先に解いた分を消さない（書く前に取り込む）', async () => {
    const c = await open({ 'a-0': rec() });
    localStorage.setItem('x-cards-v1', JSON.stringify({ ...c.disk(), 'a-9': rec({ last: NOW - 5, iv: 7 }) }));
    c.grade.gradeCard(2);
    expect(c.disk()['a-9'].iv).toBe(7);
    expect(c.SRS['a-9'].iv).toBe(7);
  });
  it('isMyRecords・recordSlot：今の控えの名前だけ', async () => {
    const c = await open();
    expect([c.records.isMyRecords('x-cards-v1'), c.records.isMyRecords('x-cards-undone'), c.records.isMyRecords(null), c.records.recordSlot()]).toEqual([true, false, false, '']);
  });
});

describe('fixRecs・inheritOld（記録を直す処理）', () => {
  it('朝4時に置き直す → ページの処理 → 日ならし の順。どれかが変えたら true。もう一度かけると false', async () => {
    const order: string[] = [];
    const c = await openCards({ decks: [deck('d', cards('a', 2))], now: NOW, srs: { 'a-0': rec() }, loaded: false, def: { fixRecs: () => {
      order.push(new Date(c.SRS['a-1'].due).getHours() + '時');
      return false;
    } } });
    c.SRS['a-1'] = rec({ due: at(12, 25, 0), iv: 5 });
    expect(c.records.fixRecs()).toBe(true);
    expect(c.records.fixRecs()).toBe(false);
    expect(order).toEqual(['4時', '4時']);
  });
  it('id が変わったカードは、前の id の記録を引き継ぐ（1回だけ。今の記録があれば変えない。前の記録は残す）', async () => {
    const cs: Card[] = [{ id: 'n1', old: 'o1' }, { id: 'n2', old: 'o2' }, { id: 'n3', old: 'なし' }];
    const old = rec({ iv: 9, g: 1, ms: 1, fx: 1, last: 5 });
    const c = await open({ o1: old, o2: old, n2: rec({ iv: 1 }) }, {}, NOW, cs);
    expect(c.records.inheritOld()).toBe(true);
    expect(c.SRS.n1).toEqual({ ef: 2.5, iv: 9, reps: 1, due: TODAY + 9 * DAY, lapses: 0, first: 1, last: 5 });
    expect(c.SRS.n2.iv).toBe(1);
    expect(c.SRS.n3).toBeUndefined();
    expect(c.SRS.o1).toEqual(old);
    expect(c.records.inheritOld()).toBe(false);
  });
});

describe('アカウントとの合わせ方（mergeCards・mergeShard・cardsIn）', () => {
  it('last が新しいほうを残す。変わらなければ false（書き直さない）', async () => {
    const c = await open({ 'a-0': rec({ last: 5 }), 'a-1': rec({ last: 5 }) });
    const { mergeCards } = c.records;
    expect(mergeCards({ 'a-0': rec({ last: 4, iv: 9 }), 'a-1': rec({ last: 5, iv: 9 }) })).toBe(false);
    expect(c.SRS['a-0'].iv).toBe(1);
    expect(mergeCards({ 'a-0': rec({ last: 6, iv: 9 }), 'a-2': rec({ last: 1 }) })).toBe(true);
    expect([c.SRS['a-0'].iv, Object.keys(c.disk()).length]).toEqual([9, 3]);
  });
  it('文書がない・中身がない・こわれた文書は、記録がないものとして扱う', async () => {
    const { records } = await open();
    for (const [exists, data] of [[false, { cards: { a: rec() } }], [true, undefined], [true, {}], [true, { cards: null }]] as const) expect(records.cardsIn({ exists, data: () => data })).toEqual({});
    expect(records.mergeShard({ exists: false, data: () => ({}) }, 0)).toBe(false);
  });
});

describe('アカウントへ送る', () => {
  it('つなぐと、足りない分を両方に足す。どちらの記録も消えない', async () => {
    const acc = connectTo('u1', account({ 'a-1': rec({ last: 9, iv: 7 }), 'a-2': rec({ last: 9, iv: 7 }), 消えたカード: rec({ last: 3 }) }));
    const c = await open({ 'a-0': rec({ last: 8 }), 'a-1': rec({ last: 10, iv: 3 }), 'a-2': rec({ last: 2 }) });
    c.app.connect();
    await wait();
    const want = { 'a-0': 8, 'a-1': 10, 'a-2': 9, 消えたカード: 3 };
    expect(Object.fromEntries(Object.entries(c.SRS).map(([k, r]) => [k, r.last]))).toEqual(want);
    expect(Object.fromEntries(Object.entries(inAccount(acc.docs)).map(([k, r]) => [k, r.last]))).toEqual(want);
    expect(c.records.hasUnsent()).toBe(false);
    expect(c.text$('#sync')).toBe('');
  });
  it('記録は page.shards 個の、キーで決まる文書へ。変わった文書だけ書く', async () => {
    const acc = connectTo('u1');
    const c = await open({ 'a-0': rec() }, { shards: 16, docs: 'k330-' });
    c.app.connect();
    await wait();
    expect(acc.docs.get('k330-srs-' + shardOf('a-0', 16))?.cards).toHaveProperty('a-0');
    acc.wrote.length = 0;
    c.SRS['a-3'] = rec({ last: NOW });
    await c.records.pushRemote();
    expect(acc.wrote).toEqual(['k330-srs-' + shardOf('a-3', 16)]);
    await c.records.pushRemote();
    expect(acc.wrote).toHaveLength(1);
  });
  it('20回ごと・30秒後にまとめて送る。今日の分を終えたときは、すぐ', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() }, {}, NOW, cards('a', 60));
    c.app.connect();
    await wait();
    await c.limits.limits.set('d', { n: 60 });
    c.screen.restart();
    acc.wrote.length = 0;
    const sent = () => new Set(acc.wrote.filter((n) => n.startsWith('x-srs'))).size;
    for (let i = 0; i < 19; i++) c.grade.gradeCard(2);
    await wait(29_000);
    expect(sent()).toBe(0);
    c.grade.gradeCard(2);
    await wait();
    expect(sent()).toBe(4);
    acc.wrote.length = 0;
    c.grade.gradeCard(2);
    await wait(29_999);
    expect(sent()).toBe(0);
    await wait(1);
    expect(sent()).toBe(1);
    acc.wrote.length = 0;
    for (let i = 0; i < 19; i++) c.grade.gradeCard(2);   // 送ったあとは、また0枚から数える
    await wait();
    expect(sent()).toBe(0);
    c.grade.gradeCard(2);
    await wait();
    expect(sent()).toBe(4);
    acc.wrote.length = 0;
    while (c.today.curCard()) c.grade.gradeCard(2);
    await wait();
    expect(c.records.hasUnsent()).toBe(false);
  });
  it('書く前に、別の端末が書いた分を取り込む（読んでから書くまでの間に書かれた分も）', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 5 }) }));
    const c = await open({ 'a-0': rec({ last: 5 }) });
    c.app.connect();
    await wait();
    const other = account({ 'a-0': rec({ last: 5 }), ...Object.fromEntries(cards('a', N).slice(3).map((x) => [x.id, rec({ last: 50, iv: 7 })])) });
    for (const [k, d] of other) acc.docs.set(k, d);
    c.grade.gradeCard(2);   // a-1
    c.grade.gradeCard(2);   // a-2
    await wait(30_000);
    const got = inAccount(acc.docs);
    expect(Object.keys(got).sort()).toEqual(cards('a', N).map((x) => x.id).sort());
    expect(got['a-1'].last).toBe(NOW);
    expect(got['a-11'].last).toBe(50);
  });
  it('「1つ戻る」で消した記録は、アカウントからも消える（ほかの記録はそのまま）', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    c.grade.gradeCard(2);
    c.records.pushNow();
    await wait();
    expect(inAccount(acc.docs)).toHaveProperty('a-0');
    c.grade.undoLast();
    expect(c.records.hasUnsent()).toBe(true);
    await wait(30_000);
    expect(Object.keys(inAccount(acc.docs))).toEqual(['z']);
    expect(c.records.hasUnsent()).toBe(false);
    for (let i = 0; i < 4; i++) {   // どの文書に入っている記録でも
      const k = cards('a', N).map((x) => x.id).find((id) => shardOf(id, 4) === i) as string;
      c.SRS[k] = rec();
      await c.records.pushRemote();
      expect(inAccount(acc.docs)).toHaveProperty(k);
      delete c.SRS[k];
      c.mod.UNDONE[k] = NOW;   // 取り消した覚えがなければ、アカウントにある記録は消さずに取り込む
      expect(c.records.hasUnsent()).toBe(true);
      await c.records.pushRemote();
      expect(Object.keys(inAccount(acc.docs))).toEqual(['z']);
    }
  });
  it('電波が切れたら知らせて、間をあけて送り直す。戻ったらすぐ送る', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    acc.offline(true);
    c.grade.gradeCard(2);
    await wait(30_000);
    expect(c.text$('#sync')).toBe('アカウントに保存できていません。記録はこの端末に残っていて、つながったら自動で送ります');
    expect(c.disk()).toHaveProperty('a-0');
    await wait(10_000);
    acc.offline(false);
    expect(inAccount(acc.docs)).not.toHaveProperty('a-0');
    window.dispatchEvent(new Event('online'));
    await wait();
    expect(inAccount(acc.docs)).toHaveProperty('a-0');
    expect(c.text$('#sync')).toBe('');
    acc.offline(true);
    c.grade.gradeCard(2);
    await wait(30_000);
    acc.offline(false);
    await wait(10_000);   // 電波が戻った知らせが来なくても、10秒後に
    expect(inAccount(acc.docs)).toHaveProperty('a-1');
  });
  it('送れないあいだは、10秒・20秒・40秒…と間をのばして試す。送れたら、また10秒から', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    for (const card of ['a-0', 'a-1']) {
      acc.offline(true);
      c.grade.gradeCard(2);
      await wait(30_000 + 10_000);   // 30秒後と、その10秒後の2回とも送れない
      acc.offline(false);
      await wait(19_900);
      expect(inAccount(acc.docs)).not.toHaveProperty(card);
      await wait(100);
      expect(inAccount(acc.docs)).toHaveProperty(card);
    }
  });
  it('1つの文書だけ書けなくても、ほかの文書は送る', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    const bad = 'x-srs-' + shardOf('a-0', 4);
    acc.deny(bad);
    for (const x of cards('a', N)) c.SRS[x.id] = rec({ last: NOW });
    await c.records.pushRemote();
    expect(c.records.hasUnsent()).toBe(true);
    const got = inAccount(acc.docs);
    for (const x of cards('a', N)) expect(x.id in got).toBe('x-srs-' + shardOf(x.id, 4) !== bad);
    acc.deny(null);
    await wait(10_000);
    expect(c.records.hasUnsent()).toBe(false);
  });
  it('sendAll：送っている途中なら待って、全部送れたら true。送れなければ false', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    for (const x of cards('a', N)) c.SRS[x.id] = rec({ last: NOW });
    void c.records.pushRemote();
    expect(c.records.isWriting()).toBe(true);
    c.SRS['a-0'] = rec({ last: NOW + 1 });
    const done = c.records.sendAll();
    await wait(1000);
    expect(await done).toBe(true);
    expect(inAccount(acc.docs)['a-0'].last).toBe(NOW + 1);
    acc.offline(true);
    c.SRS['a-0'] = rec({ last: NOW + 2 });
    const failed = c.records.sendAll();
    await wait(1000);
    expect(await failed).toBe(false);
  });
  it('送る途中で取り込んだ記録から、ほかの文書の記録もできたら、それも送る（id が変わったカードの引き継ぎ）', async () => {
    const pick = (pre: string, i: number) => Array.from({ length: 99 }, (_, n) => pre + n).find((id) => shardOf(id, 4) === i) as string;
    const oldId = pick('o', 3), newId = pick('n', 0), mine = pick('m', 3);
    for (const all of [false, true]) {
      const acc = connectTo('u1');
      let inherit = () => false;
      const c = await open({ z: rec() }, { fixRecs: () => inherit() }, NOW, [{ id: newId, old: oldId }, { id: mine }]);
      inherit = c.records.inheritOld;
      c.app.connect();
      await wait();
      for (const [k, d] of account({ [oldId]: rec({ last: 9 }) })) acc.docs.set(k, d);   // 別の端末で解いた分
      c.SRS[mine] = rec({ last: NOW });
      if (all) expect(await c.records.sendAll()).toBe(true);
      else {
        await c.records.pushRemote();
        expect(c.records.hasUnsent()).toBe(true);
        await wait(30_000);
      }
      expect(inAccount(acc.docs)).toHaveProperty(newId);
      expect(c.records.hasUnsent()).toBe(false);
      closeCards();
    }
  });
  it('送っている途中にもう一度送ることになっても、同じ文書を同時に書かない。終わってから、残りだけを1回送る', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    acc.wrote.length = 0;
    c.SRS['a-0'] = rec({ last: NOW });
    void c.records.pushRemote();
    void c.records.pushRemote();
    void c.records.pushRemote();
    await wait();
    const doc = 'x-srs-' + shardOf('a-0', 4);
    expect(acc.wrote).toEqual([doc]);
    void c.records.pushRemote();
    c.SRS['a-0'] = rec({ last: NOW + 1 });
    void c.records.pushRemote();
    await wait();
    expect(acc.wrote).toEqual([doc, doc]);
    expect(inAccount(acc.docs)['a-0'].last).toBe(NOW + 1);
    expect(c.records.isWriting()).toBe(false);
  });
  it('送り終わったら、次に送る予定を残さない', async () => {
    connectTo('u1', account({ z: rec() }));
    const c = await open({ z: rec() });
    c.app.connect();
    await wait(60_000);
    const timers = vi.getTimerCount();
    c.SRS['a-0'] = rec({ last: NOW });
    await c.records.pushRemote();
    expect(vi.getTimerCount()).toBe(timers);
  });
});

describe('アカウントにつなぐ（connect）', () => {
  it('記録のない端末：アカウントの記録が届いてからカードを出す（進み具合が初めからにならない）', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 9, iv: 7, due: TODAY + DAY }) }));
    const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW, loaded: false });
    c.app.decksLoaded();
    expect([c.text$('#card'), c.$('#prog').hidden]).toEqual(['記録を読み込んでいます…', true]);
    c.app.connect();
    await wait();
    expect([c.today.curCard()?.id, c.$('#prog').hidden]).toEqual(['a-1', false]);
    expect(acc.docs.get('x-srs-' + shardOf('a-0', 4))?.updated).toBe(1);   // 変わらない文書は書かない
  });
  it('記録のない端末で電波がなければ、10秒待って出す。そのあと届いたら合わせる（解いた分も残る）', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 9, iv: 7, due: TODAY + DAY }) }));
    acc.offline(true);
    const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW, loaded: false });
    c.app.decksLoaded();
    c.app.connect();
    await wait(100);
    expect(c.today.curCard()?.id).toBe('a-0');   // 読めないと分かったら、すぐ
    expect(c.text$('#sync')).toContain('アカウントに保存できていません');
    c.grade.gradeCard(0);
    acc.offline(false);
    await wait(60_000);
    expect(c.SRS['a-0'].last).toBe(NOW + 100);
    expect(inAccount(acc.docs)['a-0'].last).toBe(NOW + 100);
    expect(c.text$('#sync')).toBe('');
  });
  it('記録のない端末で、読み込みの返事が来ないままなら、10秒で出す', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 9, iv: 7, due: TODAY + DAY }) }));
    acc.hang('read');
    const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW, loaded: false });
    c.app.decksLoaded();
    c.app.connect();
    await wait(9_999);
    expect(c.text$('#card')).toBe('記録を読み込んでいます…');
    await wait(1);
    expect(c.today.curCard()?.id).toBe('a-0');
    expect(c.text$('#card')).toContain('問0');
  });
  it('記録が届いたら、写しを作り終わるのを待たずに出す', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 9, iv: 7, due: TODAY + DAY }) }));
    acc.hang();
    const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW, loaded: false });
    c.app.decksLoaded();
    c.app.connect();
    await wait();
    expect(c.text$('#card')).toContain('問1');
  });
  it('送るものがなくても、つながったら知らせを消す', async () => {
    const same = { 'a-0': rec({ last: 9 }) }, acc = connectTo('u1', account(same));
    acc.offline(true);
    const c = await open(same);
    c.app.connect();
    await wait(100);
    expect(c.text$('#sync')).toContain('アカウントに保存できていません');
    acc.offline(false);
    await wait(60_000);
    expect([c.text$('#sync'), acc.wrote.some((n) => n.startsWith('x-srs-'))]).toEqual(['', false]);
  });
  it('アカウントから取り込んだ夜0時の復習日も、朝4時に直して送り返す', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 9, due: TODAY + 9 * DAY - 4 * HOUR }) }));
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    expect([c.SRS['a-0'].due, inAccount(acc.docs)['a-0'].due]).toEqual([TODAY + 9 * DAY, TODAY + 9 * DAY]);
  });
  it('読めるまでは、絶対に書かない', async () => {
    const acc = connectTo('u1', account({ 'a-0': rec({ last: 9 }) }));
    acc.offline(true);
    const c = await open({ 'a-1': rec() });
    c.app.connect();
    for (let i = 0; i < 5; i++) c.grade.gradeCard(2);
    c.records.pushNow();
    await wait(200_000);
    expect(acc.wrote).toEqual([]);
    acc.offline(false);
    await wait(300_000);
    expect(Object.keys(inAccount(acc.docs))).toHaveLength(6);
  });
  it('ログインしていなければ、この端末だけに保存する', async () => {
    const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW, loaded: false });
    c.app.decksLoaded();
    c.app.connect();
    await wait();
    expect(c.st.ready).toBe(true);
    c.grade.gradeCard(2);
    await wait(60_000);
    expect(c.disk()).toHaveProperty('a-0');
    expect(c.text$('#sync')).toBe('読み込んでいます…');   // 案内は bridge.ts が書く（ここにはない）
    expect(c.records.hasAccount()).toBe(false);
  });
  it('はじめて書く前に、アカウントの記録の写し（bk1229）を1回だけ作る', async () => {
    const before = account({ 'a-0': rec({ last: 9 }), 'a-1': rec({ last: 9 }) });
    const copy = JSON.parse(JSON.stringify([...before])) as [string, object][];
    const acc = connectTo('u1', before);
    const c = await open({ 'a-0': rec({ last: 20 }) });
    c.app.connect();
    await wait();
    for (const [name, d] of copy) expect(acc.docs.get(name.replace('x-', 'x-bk1229-'))).toEqual(d);
    const first = acc.wrote.findIndex((n) => n.startsWith('x-srs-'));
    expect(acc.wrote.slice(0, first).filter((n) => n.startsWith('x-bk1229'))).toHaveLength(copy.length + 1);
    expect(localStorage.getItem('x-cards-bk1229:u1')).toBe('1');
  });
  it('別の人の控えが残っている端末：混ぜない・送らない・前の人の控えも残す', async () => {
    const A = 'a'.repeat(28), B = 'b'.repeat(28);
    login(A);
    const acc1 = connectTo(A);
    const a = await open({ 'a-0': rec({ last: 9 }) });
    a.app.connect();
    await wait();
    expect(inAccount(acc1.docs)).toHaveProperty('a-0');
    const kept = localStorage.getItem('x-cards-v1');
    // 次の人（勉強ホームのログインは、まだ前の人のまま）
    const acc2 = connectTo(B, account({ 'a-5': rec({ last: 7 }) }));
    const b = await open(undefined, {}, NOW + DAY);
    expect(Object.keys(b.SRS)).toEqual(['a-0']);
    b.grade.gradeCard(2);
    b.app.connect();
    await wait();
    expect(b.SRS['a-0']).toBeUndefined();
    expect(b.grade.canUndo()).toBe(false);
    b.records.pushNow();
    await wait();
    expect(Object.keys(inAccount(acc2.docs)).sort()).toEqual(['a-1', 'a-5']);   // 開いてから解いた分（a-1）は、その人の分
    expect(localStorage.getItem('x-cards-v1')).toBe(kept);   // 前の人の控えには、次の人が解いた分も残らない
    expect(Object.keys(JSON.parse(localStorage.getItem('x-cards-v1:' + B) ?? '') as Recs).sort()).toEqual(['a-1', 'a-5']);
    expect(b.limits.limitsKey()).toBe('x-cards-limits:' + B);
  });
  it('前の版の、1つにまとまった記録（英語の srs）も読む。書き込まない', async () => {
    const old = { cards: { 'a-0': rec({ last: 4, iv: 9 }), 'a-1': rec({ last: 4 }) } };
    const acc = connectTo('u1', new Map([['srs', old], ...account({ 'a-1': rec({ last: 8 }) }, 4, 'srs-')]) as Docs);
    const c = await open({}, { docs: '', legacyDoc: 'srs' });
    c.app.connect();
    await wait();
    expect([c.SRS['a-0'].iv, c.SRS['a-1'].last]).toEqual([9, 8]);
    expect(acc.docs.get('srs')).toEqual(old);
    expect(acc.wrote).not.toContain('srs');
    expect(inAccount(acc.docs, 'srs-')).toHaveProperty('a-0');
  });
  it('上限の設定も読む。戻ってきたとき、別の端末で進めた分を取り込む', async () => {
    const acc = connectTo('u1', new Map([['x-limits', { decks: { d: { n: 2 } }, at: 1 }]]) as Docs);
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    expect(c.text$('#limNow')).toBe('今日 新規 0 / 2・復習 0');
    expect(c.st.queue).toHaveLength(2);
    for (const [k, d] of account({ 'a-0': rec({ last: NOW, iv: 7, due: TODAY + 7 * DAY }) })) acc.docs.set(k, { ...d, cards: { ...(acc.docs.get(k)?.cards as object), ...(d.cards as object) } });
    visible('hidden');
    visible('visible');
    await wait();
    expect(c.today.curCard()?.id).toBe('a-1');
  });
  it('アカウントを読み直すのは、画面に戻ったときだけ。離れるとき・送っている途中は読まない', async () => {
    const acc = connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    const n = acc.reads();
    visible('hidden');
    await wait();
    expect(acc.reads()).toBe(n);
    visible('visible');
    await wait();
    expect(acc.reads()).toBe(n + 5);   // 記録の4つと、上限の設定
    visible('hidden');
    acc.hang();
    c.SRS['a-0'] = rec({ last: NOW });
    void c.records.pushRemote();
    expect(c.records.isWriting()).toBe(true);
    visible('visible');
    await wait();
    expect(acc.reads()).toBe(n + 6);   // 上限の設定だけ
  });
  it('ページの onAccount に、その人の文書を開く関数を渡す', async () => {
    connectTo('u1', new Map([['imported', { at: 1 }]]) as Docs);
    let got: unknown;
    const c = await open({}, { onAccount: (doc) => void doc('imported').get().then((s) => (got = s.data())) });
    c.app.connect();
    await wait();
    expect(got).toEqual({ at: 1 });
  });
  it('10秒たっても、もう始めていれば画面を作り直さない（開いた答えが閉じない）', async () => {
    connectTo('u1');
    const c = await open({ z: rec() });
    c.app.connect();
    await wait();
    c.$('#card').click();
    await wait(10_000);
    expect([c.st.flipped, c.$('.fcans').hidden]).toEqual([true, false]);
  });
  it('つながったときにカードがまだなら、画面はそのまま。カードを読み込んだときに、アカウントの記録で出す', async () => {
    connectTo('u1', account({ 'a-0': rec({ last: 9, iv: 7, due: TODAY + DAY }) }));
    const decks: ReturnType<typeof deck>[] = [];
    const c = await openCards({ decks, now: NOW, loaded: false });
    c.app.connect();
    await wait();
    expect(c.text$('#card')).toBe('カードを読み込んでいます…');
    decks.push(deck('d', cards('a', 3)));
    c.app.decksLoaded();
    expect(c.today.curCard()?.id).toBe('a-1');
  });
  it('ログインしている人が分からなければ（user がない・id が空）、どの文書も読まず、この端末だけで始める', async () => {
    for (const user of [null, { id: async () => '' }]) {
      const acc = connectTo('u1'), bridge = (window as unknown as { claude: { use: (n: string) => Promise<unknown> } }).claude, use = bridge.use;
      bridge.use = async (name) => (name === 'user' ? user : use(name));
      const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW, loaded: false });
      c.app.decksLoaded();
      c.app.connect();
      await wait();
      expect([c.st.ready, c.records.hasAccount(), acc.reads(), c.text$('#sync')]).toEqual([true, false, 0, '読み込んでいます…']);
    }
  });
  it('別の人の控えに替わったら、上限の設定もその人のもの。その人の控えの夜0時の復習日も朝4時に直す', async () => {
    const A = 'a'.repeat(28), B = 'b'.repeat(28), late = rec({ due: TODAY + 9 * DAY - 4 * HOUR });
    login(A);
    localStorage.setItem('x-cards-owner', JSON.stringify({ uid: A, at: 1 }));
    localStorage.setItem('x-cards-owner:' + B, JSON.stringify({ uid: B, at: 1 }));
    localStorage.setItem('x-cards-limits', JSON.stringify({ decks: { d: { n: 1 } }, at: 5 }));
    localStorage.setItem('x-cards-limits:' + B, JSON.stringify({ decks: { d: { n: 4 } }, at: 5 }));
    localStorage.setItem('x-cards-v1:' + B, JSON.stringify({ z: late }));
    connectTo(B, account({ z: late }));
    const c = await open({ 'a-0': rec() });
    expect(c.text$('#limNow')).toContain('新規 0 / 1');
    c.app.connect();
    await wait();
    expect(c.text$('#limNow')).toContain('新規 0 / 4');
    expect(c.SRS).toEqual({ z: { ...late, due: TODAY + 9 * DAY } });
  });
  it.each(['x-srs-', 'srs'])('アカウントのほうが進んでいたら（%s）、出しているカードも変える', async (pre) => {
    const newer = { 'a-0': rec({ last: NOW, iv: 7, due: TODAY + 7 * DAY }) };
    connectTo('u1', pre === 'srs' ? (new Map([['srs', { cards: newer }]]) as Docs) : account(newer));
    const c = await open({ z: rec() }, pre === 'srs' ? { legacyDoc: 'srs' } : {});
    expect(c.today.curCard()?.id).toBe('a-0');
    c.app.connect();
    await wait();
    expect(c.today.curCard()?.id).toBe('a-1');
  });
  it('答えを開いているときに上限の設定が届いたら、カードはそのままで、上限の表示だけ変える', async () => {
    connectTo('u1', new Map([['x-limits', { decks: { d: { n: 2 } }, at: 1 }]]) as Docs);
    const c = await open({ z: rec() });
    c.$('#card').click();
    c.app.connect();
    await wait();
    expect([c.text$('#limNow'), c.st.flipped]).toEqual(['今日 新規 0 / 2・復習 0', true]);
  });
});
