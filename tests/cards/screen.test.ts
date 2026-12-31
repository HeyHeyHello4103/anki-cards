// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { PageDef, Rec } from '../../src/cards/types';
import { DAY, MIN, at, cards, closeCards, deck, openCards, rec, setKeyboard } from './harness';

// 画面を作る（src/cards/screen.ts）
afterEach(closeCards);
const NOW = at(12, 20, 20), TODAY = at(12, 20, 4);
const sec = (i: number) => ({ sec: '第' + (i % 2 ? 2 : 1) + '章', imp: 'AB'[i % 2] });
const open = (def: Partial<PageDef> = {}, srs: Record<string, Rec> = {}, n = 6) =>
  openCards({ decks: [deck('d', cards('a', n, sec), { name: '古文<1>', group: '国語' }), deck('e', cards('b', 2), { name: '漢文', group: '国語' })], now: NOW, srs, def });
type Page = Awaited<ReturnType<typeof open>>;
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const filters = () => all('#filters .frow').map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim());

describe('上のデッキの列（drawDecks）', () => {
  it('名前・全体の枚数・解いた割合・今日の残り。押すとそのデッキのはじめから', async () => {
    const c = await open({}, { 'a-0': rec({ iv: 7, due: TODAY + DAY }) });
    expect(all('.dglab').map((x) => x.textContent)).toEqual(['国語']);
    expect(all('#decks .decks > .deck')).toHaveLength(2);
    expect(all('.deck').map((b) => [...b.children].map((x) => x.textContent))).toEqual([['古文<1>', '全6枚　17%', '今日 5'], ['漢文', '全2枚　0%', '今日 2']]);
    c.st.allPos = 3;
    all('.deck')[1].click();
    expect([c.st.deckKey, c.st.allPos, c.today.curCard()?.id]).toEqual(['e', 0, 'b-0']);
    expect(all('.deck').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });
  it('横にスライドする形にする（名前は「・」のあとで折り返せる）', async () => {
    await openCards({ decks: [deck('d', cards('a', 1), { name: '動詞句・副詞句' })], now: NOW });
    expect(all('.deck .dn')[0].innerHTML).toBe('動詞句・<wbr>副詞句');
  });
  it('今日の残りは、絞り込んでもデッキ全体。0なら何も書かない', async () => {
    const c = await open();
    c.SEC.d = ['第1章'];
    c.screen.restart();
    expect(all('.deck .dc').map((x) => x.textContent)[1]).toBe('今日 6');
    for (let i = 0; i < 3; i++) c.grade.gradeCard(2);
    c.SEC.d = [];
    c.screen.restart();
    for (let i = 0; i < 3; i++) c.grade.gradeCard(2);
    expect(all('.deck .dc').map((x) => x.textContent?.trim())[1]).toBe('');
  });
  it('まだ読み込んでいないデッキは、押せないボタンで場所を空けておく。列の知らせも出す。空の列は出さない', async () => {
    const c = await open({ rows: () => [{ label: '英', items: [{ wait: '鉄壁', bad: false }, { wait: '表現', bad: true }], note: '読み込めなかったカードがあります' }, { label: '空', items: [] }] });
    expect(all('.deck').map((b) => [(b as HTMLButtonElement).disabled, b.textContent])).toEqual([[true, '鉄壁読み込み中…'], [true, '表現読み込み失敗']]);
    expect(all('.dglab').map((x) => x.textContent)).toEqual(['英']);
    expect(c.text$('.dload')).toBe('読み込めなかったカードがあります');
  });
});

describe('絞り込みの行（どのデッキでも同じ4つ）', () => {
  it('形式・区分・重要度・定着度。ないものは「標準」「すべて」だけ', async () => {
    const c = await open();
    expect(filters()).toEqual([expect.stringMatching(/^形式 ?標準$/), expect.stringMatching(/^区分 ?すべて/), expect.stringMatching(/^重要度 ?すべて/), expect.stringMatching(/^定着度 ?すべて/)]);
    expect(filters()[0]).not.toContain('穴埋め');
    c.st.deckKey = 'e';
    c.screen.restart();
    expect(all('#filters .frow')).toHaveLength(4);
  });
  it('穴埋めのあるデッキは「標準」「穴埋め」。押すと切りかわって、はじめから', async () => {
    let cz = false;
    const c = await open({ form: (dk) => (dk === 'd' ? { cz, onPick: (v) => (cz = v) } : null) });
    const chips = () => all('#filters .frow:first-child button').map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
    expect(chips()).toEqual([['標準', 'true'], ['穴埋め', 'false']]);
    c.st.allPos = 2;
    all('#filters .frow:first-child button')[1].click();
    expect(cz).toBe(true);
    expect(chips()).toEqual([['標準', 'false'], ['穴埋め', 'true']]);
    expect(c.st.allPos).toBe(0);
  });
  it('窓で選ぶと、そのデッキだけ絞り込んで、はじめのカードから', async () => {
    for (const [row, picked, ids] of [[1, 'SEC', ['a-1', 'a-3', 'a-5']], [2, 'IMP', ['a-1', 'a-3', 'a-5']], [3, 'STA', ['a-0']]] as const) {
      const c = await open({ impOf: (x) => x.imp, imps: [['A', 'A'], ['B', 'B']] }, { 'a-0': rec({ due: TODAY, iv: 1 }) });
      c.key('w');
      c.key('d');
      expect(c.st.qpos).toBe(1);
      all('#filters .frow')[row].querySelector('button')?.click();
      all('dialog.lim .pickrow')[2].click();
      c.$('dialog.lim .limok').click();
      expect(c[picked].d).toHaveLength(1);
      expect(c[picked].e ?? []).toEqual([]);
      expect(c.decks.curCards().map((x) => x.id)).toEqual(ids);
      expect(c.st.qpos).toBe(0);
      closeCards();
    }
  });
  it('区分のないデッキ（英熟語）では、区分の絞り込みを外して「すべて」にする', async () => {
    const c = await open({ byImp: () => true, impOf: (x) => x.imp, imps: [['A', 'A'], ['B', 'B']] });
    c.SEC.d = ['第1章'];   // 区分で絞れたころの画面から戻したとき
    c.screen.restart();
    expect(c.text$('.plab')).toBe('解いたカード');
    expect(c.st.queue).toHaveLength(6);
    expect(filters().slice(1, 3)).toEqual(['区分すべて', '重要度すべて']);
    all('#filters .frow')[2].querySelector('button')?.click();   // 重要度を選ぶ窓
    expect(c.text$('dialog.lim')).toMatch(/A.*3.*B.*3/);
  });
});

describe('進み具合と、いちばん下の枚数', () => {
  it('解いた割合・定着・今日の分。絞り込みの名前を付ける', async () => {
    const srs = { 'a-0': rec({ iv: 7, last: NOW, due: TODAY + 7 * DAY }), 'a-2': rec({ iv: 1, due: NOW - 1, last: 5, lapses: 2 }), 'a-1': rec({ iv: 1, last: 5, due: NOW - 1, lapses: 1 }) };
    const c = await open({ impOf: (x) => x.imp, imps: [['A', 'A'], ['B', 'B']] }, srs);
    expect(c.text$('.prow')).toBe('解いたカード50%3 / 6枚定着 17%');
    expect(c.text$('.plegend')).toBe('定着 1学習中 2まだ解いていない 3');
    expect(c.text$('.ptoday')).toBe('今日の分1 / 6枚');
    expect(c.text$('#stats')).toBe('期限切れ 2一度でも忘れた 2苦手（2回以上忘れた） 1');
    c.SEC.d = ['第1章'];
    c.IMP.d = ['A'];
    c.STA.d = ['learn', 'none'];
    c.screen.restart();
    expect(c.text$('.plab')).toBe('第1章・重要度A・学習中・未学習 の解いたカード');
    c.$('#mList').click();
    expect([c.$('#prog').hidden, c.text$('#stats')]).toEqual([true, '']);
  });
  it('帯の長さ：解いたカード全体と、今日の分。ちょうど今が復習の時刻のカードも「期限切れ」', async () => {
    const srs = { 'a-0': rec({ iv: 7, last: NOW, due: TODAY + 7 * DAY }), 'a-1': rec({ iv: 0, last: 5, due: NOW }), 'a-2': rec({ iv: 0, last: NOW, first: 5, due: NOW + 5 * MIN }) };
    const c = await open({}, srs);
    expect(all('.ptrack span').map((x) => [x.className, parseFloat(x.style.width).toFixed(1)])).toEqual([['s-solid', '16.7'], ['s-learn', '33.3'], ['s-none', 'NaN']]);
    expect(c.text$('.ptoday')).toBe('今日の分1 / 6枚');   // a-2 はもう一度出るのを待っているので、残りのほうに数える
    expect(c.$('.ttrack span').style.width).toBe('17%');
    expect(c.text$('#stats')).toContain('期限切れ 1');
  });
  it('×が待っているうちは「完了」にしない', async () => {
    const c = await open({}, {}, 1);
    c.grade.gradeCard(0);
    expect(c.text$('.ptoday')).toBe('今日の分0 / 1枚');
    c.grade.gradeCard(1);
    expect(c.text$('.ptoday')).toBe('今日の分完了');
    expect(c.$('.ptoday').classList.contains('done')).toBe(true);
  });
});

describe('カード（render・flip）', () => {
  it('前回のようすと、評価したときの次の復習。はじめてのカードは「新規」「定着済み・7日後」', async () => {
    const c = await open({}, { 'a-0': rec({ iv: 3, reps: 2, due: TODAY - DAY, lapses: 2 }) });
    expect(c.text$('.st')).toBe('前回の間隔 3日 忘れた回数 2');
    expect(['g0', 'g1', 'g2'].map((id) => c.text$('#' + id))).toEqual(['10分後', '4日後', '8日後']);
    c.grade.gradeCard(2);
    expect(c.text$('.st')).toBe('新規');
    expect(['g0', 'g1', 'g2'].map((id) => c.text$('#' + id))).toEqual(['10分後', '明日', '定着済み・7日後']);
  });
  it('意味が2つ以上：評価のボタンの代わりに「記録して次へ」。案内はキーボードのある端末とスマホで変える', async () => {
    const ds = [deck('d', [{ id: 'm', q: 'q', a: 'a', ss: ['1', '2'] }, { id: 'n', q: 'q', a: 'a' }])];
    const c = await openCards({ decks: ds, now: NOW, def: { partName: () => '意味', face: (_c, s) => ({ where: [], front: '', ans: s ? [c0(s.ss)] : [] }) } });
    function c0(ss: string[]) {
      return ss.join();
    }
    expect([c.$('#gsub').hidden, ...all('#grade [data-g]').map((b) => b.hidden), c.$('#grade').classList.contains('multi')]).toEqual([false, true, true, true, true]);
    expect(c.text$('#gsub small')).toBe('○は定着済み（7日後）・△は明日・×は10分後に出ます');
    expect(c.text$('.fchint')).toBe('');
    c.screen.flip();
    expect(c.text$('.fchint')).toContain('上から順に、わかったらD');
    c.screen.flip();
    setKeyboard(false);
    c.screen.flip();
    expect(c.text$('.fchint')).toBe('タップで✓→×→△と変わります。つけたら下で記録');
    c.$('#gsub').click();
    expect([c.$('#gsub').hidden, ...all('#grade [data-g]').map((b) => b.hidden)]).toEqual([true, false, false, false]);
    c.st.mode = 'all';
    c.st.allPos = 0;
    c.screen.render();
    expect(c.text$('#gsub small')).toBe('×にした意味だけ早めにもう一度出ます');
  });
  it('次のカードでは、答え・評価のボタン・前のカードで選んだ印を元に戻す', async () => {
    const two = (id: string) => ({ id, q: 'q', a: 'a', ss: ['1', '2'] });
    const c = await openCards({ decks: [deck('d', [two('k'), two('m'), two('n')])], now: NOW });
    c.key('w');
    expect(c.$('#grade').hidden).toBe(false);
    for (let i = 0; i < 3; i++) c.key('d');   // 3回目の D で記録
    expect([c.today.curCard()?.id, c.st.sense?.cur]).toEqual(['m', 0]);
    c.key('w');
    c.key('d');
    c.key('d');
    expect(c.$('#gsub').classList.contains('cur')).toBe(true);
    c.key('Enter');
    expect([c.today.curCard()?.id, c.st.sense?.c.id, c.st.flipped, c.$('#grade').hidden, c.$('#gsub').classList.contains('cur')]).toEqual(['n', 'n', false, true, false]);
    c.key('w');
    c.key('d');
    c.key('d');
    c.key('Enter');
    expect([c.today.curCard(), c.st.sense, c.$('#grade').hidden]).toEqual([null, null, true]);
  });
  it('flip は onFlip（地図の差しかえ）に伝える。カードがなければ何もしない', async () => {
    const seen: boolean[] = [];
    const c = await open({ onFlip: (o) => void seen.push(o) }, {}, 1);
    c.screen.flip();
    c.screen.flip();
    c.grade.gradeCard(2);
    c.screen.flip();
    expect(seen).toEqual([true, false]);
    expect(c.st.flipped).toBe(false);
  });
  it('答えが1つのカードでは、意味ごとの案内を出さない', async () => {
    const c = await open();
    c.screen.flip();
    expect(c.text$('.fchint')).toBe('');
  });
  it('答えの欄（row・answer）：見出しは HTML にしない', async () => {
    const { screen } = await open();
    expect(screen.row('<b>', '<i>x</i>')).toBe('<div><p class="fclab">&lt;b&gt;</p><p class="fctx"><i>x</i></p></div>');
    expect(screen.row('a', 'x', 'head')).toContain('class="fctx head"');
    expect(screen.answer(null, 'a', 'x', 'head')).toBe(screen.row('a', 'x', 'head'));
  });
});

describe('全カードの位置', () => {
  it('枚数が減って位置がはみ出たら、はじめのカードから出す（別の端末や、もう一方の画面で解いたとき）', async () => {
    const c = await openCards({ decks: [deck('d', cards('a', 3))], now: NOW });
    c.STA.d = ['none'];
    c.screen.setMode('all');
    c.st.allPos = 2;
    c.screen.render();
    expect([c.today.curCard()?.id, c.text$('#count')]).toEqual(['a-2', '3 / 3']);
    c.records.mergeCards({ 'a-1': rec({ last: NOW }) });
    c.screen.refresh();
    expect([c.today.curCard()?.id, c.text$('#count')]).toEqual(['a-0', '1 / 2']);
    c.records.mergeCards({ 'a-0': rec({ last: NOW }), 'a-2': rec({ last: NOW }) });
    c.screen.refresh();
    expect([c.st.allPos, c.text$('#card')]).toEqual([0, 'この条件に合うカードはありません。']);
  });
});

describe('カードがないとき・終わったとき', () => {
  it('記録が届くまでは「記録を読み込んでいます…」。カードは出さない', async () => {
    const c = await openCards({ decks: [deck('d', cards('a', 1))], now: NOW, loaded: false });
    c.app.decksLoaded();
    expect(c.text$('#card')).toBe('記録を読み込んでいます…');
    c.key('w');
    c.key('d');
    c.key('1');
    expect(c.SRS).toEqual({});
  });
  it('終わった画面：次の復習の日と、未学習の残り', async () => {
    const c = await open({}, { 'a-0': rec({ due: TODAY + 3 * DAY, iv: 3 }) });
    await c.limits.limits.set('d', { n: 0 });
    c.screen.restart();
    expect(c.$('#card').textContent).toBe('このデッキの今日の復習は終わりました。次の復習は 12月23日から。未学習があと5枚あります（「上限設定」で増やせます）。');
    expect([c.text$('#count'), c.$('#grade').hidden]).toEqual(['', true]);
    closeCards();
    const fresh = await open();   // どのカードもまだ解いていなければ、次の復習の日は書かない
    await fresh.limits.limits.set('d', { n: 0 });
    fresh.screen.restart();
    expect(fresh.$('#card').textContent).toBe('このデッキの今日の復習は終わりました。未学習があと6枚あります（「上限設定」で増やせます）。');
  });
  it('上限に届いたとき：明日以降に回した枚数', async () => {
    const c = await open({}, Object.fromEntries(cards('a', 6).map((x) => [x.id, rec({ due: TODAY - DAY, iv: 1 })])));
    await c.limits.limits.set('d', { r: { 第1章: 0, 第2章: 0 } });
    c.screen.restart();
    expect(c.$('#card').textContent).toBe('今日の復習は上限に届きました。残りの復習6枚は明日以降に回します（「上限設定」で変えられます）。');
    c.SEC.d = ['第1章'];
    c.screen.restart();
    expect(c.$('#card').textContent).toContain('残りの復習3枚は');   // 絞り込みの中だけ数える
  });
  it('カードが1枚もないデッキ・条件に合うカードがないとき', async () => {
    const c = await openCards({ decks: [deck('n', [])], now: NOW, def: { emptyNote: '<br>添削すると追加されます。' } });
    expect(c.$('#card').textContent).toBe('まだカードがありません。添削すると追加されます。');
    expect(c.$('#prog').hidden).toBe(true);
    closeCards();
    const d = await open();
    d.STA.d = ['solid'];
    d.$('#mList').click();
    expect(d.text$('#card')).toBe('この条件に合うカードはありません。');
    expect([d.$('#list').hidden, d.$('#lsearch').hidden, d.$('#card').hidden]).toEqual([true, true, false]);
  });
});

describe('一覧（drawList・findCards・groupBy・listBySec・listRow）', () => {
  const rows = (c: Page) => [...c.$('#list').querySelectorAll('.lq')].map((x) => x.textContent);
  it('区分ごとに見出しと枚数。検索は大文字・小文字を区別しない', async () => {
    const c = await open();
    c.$('#mList').click();
    expect(all('#list h2').map((h) => h.textContent)).toEqual(['第1章 3枚', '第2章 3枚']);
    expect(rows(c)).toEqual(['問0', '問2', '問4', '問1', '問3', '問5']);
    expect(c.text$('#count')).toBe('6枚');
    const q = c.$<HTMLInputElement>('#q');
    q.value = ' 答3 ';
    q.dispatchEvent(new Event('input'));
    expect(rows(c)).toEqual(['問3']);
    expect(c.screen.searchText()).toBe('答3');
    q.value = 'ない';
    q.dispatchEvent(new Event('input'));
    expect(c.text$('.lnone')).toBe('見つかりませんでした。');
    c.st.listQ = 'ABC';
    expect(c.screen.findCards((x) => 'xabcx' + x.id)).toHaveLength(6);
  });
  it('答えを隠す：行を押すとその行だけ出る。もう一度押すと全部出る', async () => {
    const c = await open();
    c.$('#mList').click();
    c.$('#lhide').click();
    expect(c.$('#list').classList.contains('hideans')).toBe(true);
    expect(c.text$('.lhow')).toBe('行を押すとその行だけ出ます。');
    const row = all('#list .lrow')[2];
    row.click();
    expect(row.classList.contains('open')).toBe(true);
    row.click();
    expect(row.classList.contains('open')).toBe(false);
    c.$('#lhide').click();
    expect(c.$('#list').classList.contains('hideans')).toBe(false);
  });
  it('groupBy は出てくる順。listBySec は値の変わるところに小見出し', async () => {
    const { screen } = await open();
    expect(screen.groupBy([3, 1, 4, 1, 5], (n) => (n % 2 ? '奇' : '偶'))).toEqual([['奇', [3, 1, 1, 5]], ['偶', [4]]]);
    const cs = [{ id: '1', sec: '甲', y: '本試' }, { id: '2', sec: '甲', y: '追試' }, { id: '5', sec: '甲', y: '追試' }, { id: '3', sec: '乙', y: '追試' }, { id: '4' }];
    expect(screen.listBySec(cs, (x) => x.id, (x) => x.y ?? '')).toBe(
      '<section class="ltier"><h2>甲 <small>3枚</small></h2><h3>本試（1）</h3>1<h3>追試（2）</h3>25</section>' +
      '<section class="ltier"><h2>乙 <small>1枚</small></h2><h3>追試（1）</h3>3</section><section class="ltier">4</section>',
    );
    expect(screen.listRow('q', 'm', 'a', 'ja')).toBe('<div class="lrow"><div><p class="lq ja">q</p><p class="lmeta">m</p></div><div class="la">a</div></div>');
  });
});

describe('出し方（setMode）・作り直し（refresh）', () => {
  it('選んだ出し方のボタンに印。一覧ではカードを隠す', async () => {
    const c = await open({ searchHint: (dk) => dk + 'で検索' });
    const now = () => ['mDue', 'mAll', 'mList'].map((id) => c.$('#' + id).getAttribute('aria-pressed') === 'true');
    const shown = () => ['card', 'nav', 'list', 'lsearch'].map((id) => !c.$('#' + id).hidden);
    expect([now(), shown()]).toEqual([[true, false, false], [true, false, false, false]]);
    c.$('#mAll').click();
    expect([now(), shown()]).toEqual([[false, true, false], [true, true, false, false]]);
    c.$('#mList').click();
    expect([now(), shown()]).toEqual([[false, false, true], [false, false, true, true]]);
    expect(c.$<HTMLInputElement>('#q').placeholder).toBe('dで検索');
  });
  it('全カードで解いてから今日の復習にすると、解いたカードは出ない', async () => {
    const c = await open();
    c.$('#mAll').click();
    c.grade.gradeCard(2);
    c.$('#mDue').click();
    expect(c.st.queue).toEqual(['a-1', 'a-2', 'a-3', 'a-4', 'a-5']);
  });
  it('checkDay：日が変わっていなければ、画面を作り直さない', async () => {
    const c = await open();
    c.$('#card').textContent = 'そのまま';
    c.screen.checkDay();
    expect(c.text$('#card')).toBe('そのまま');
  });
  it('refresh：答えを出しているとき・一覧を見ているときは、上の列だけ。ほかは今日の分を作り直す', async () => {
    const c = await open();
    c.screen.flip();
    c.SRS['a-0'] = rec({ iv: 7, due: TODAY + DAY });
    c.screen.refresh();
    expect([c.st.flipped, c.today.curCard()?.id]).toEqual([true, 'a-0']);
    expect(all('.deck .dc')[0].textContent).toBe('全6枚　17%');
    c.screen.flip();
    c.screen.refresh();
    expect(c.today.curCard()?.id).toBe('a-1');
  });
});
