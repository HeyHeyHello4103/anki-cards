// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { askLine, impTag } from '../../src/cards/face';
import { PAGES, closeCards, scriptOf, type PageName } from './harness';
import { runPage, SAMPLE } from './page';

/**
 * カードの表（src/cards/face.ts。docs/DESIGN.md「カードの表」）。本人の希望・2026-12-31「複数意味のやつは何個意味があるか表面に書かれているか」
 * 「そこも関数にしてくれん？カードの表に何を表示するかも統一したい」
 */
afterEach(closeCards);

describe('問いの1行（askLine）', () => {
  it('答えが2つ以上なら、最後に「（Nつ）」を付ける。1つなら問いの文のまま', () => {
    expect(askLine('意味は？', 3)).toBe('<p class="fcask">意味は？（3つ）</p>');
    expect(askLine('意味は？', 1)).toBe('<p class="fcask">意味は？</p>');
    expect(askLine('意味は？', 0)).toBe('<p class="fcask">意味は？</p>');
  });
  it('問いの文に書いてあった数（前の書き方）は外して、数え直した数を付ける', () => {
    expect(askLine('かかる語は？（2つ）', 2)).toBe('<p class="fcask">かかる語は？（2つ）</p>');
    expect(askLine('読みと意味は？（2つ）', 3)).toBe('<p class="fcask">読みと意味は？（3つ）</p>');
    expect(askLine('3つの見分け方は？', 3)).toBe('<p class="fcask">見分け方は？（3つ）</p>');
    expect(askLine('2つの訳し方は？', 2)).toBe('<p class="fcask">訳し方は？（2つ）</p>');
  });
  it('答えが1つのカードの問いの文は変えない（「印の2つの海流は？」のように問題の中の数はそのまま）', () => {
    expect(askLine('印の2つの海流は？', 0)).toBe('<p class="fcask">印の2つの海流は？</p>');
    expect(askLine('かかる語は？（2つ）', 1)).toBe('<p class="fcask">かかる語は？（2つ）</p>');
  });
  it('問いの文がないカードは、答えが2つ以上のときだけ「答えは？（Nつ）」を出す', () => {
    expect(askLine(undefined, 2)).toBe('<p class="fcask">答えは？（2つ）</p>');
    expect(askLine('', 4)).toBe('<p class="fcask">答えは？（4つ）</p>');
    expect(askLine(undefined, 1)).toBe('');
    expect(askLine('', 0)).toBe('');
  });
});

describe('重要度の札（impTag）', () => {
  it('どのページも「重要度A」の同じ札。A だけ青。重要度のないカードには出さない', () => {
    expect(impTag('A')).toBe('<span class="fcimp a">重要度A</span>');
    expect(impTag('C')).toBe('<span class="fcimp">重要度C</span>');
    expect(impTag('')).toBe('');
  });
});

/* 英語は、意味ごとの例文のある和訳表現（3つのうち2つ目は例文なし）も入れる */
const juku = (id: string) => ({ id, h: 'phrase ' + id, m: '意味 ' + id, e: 'I {gave it up}.', j: '私は{それをやめた}。', imp: 'A', sec: '句動詞', q: '' });
const DATA: { [P in PageName]?: unknown } = {
  wabun: { ...SAMPLE.wabun, files: { ...SAMPLE.wabun.files, 'juku-decks.json': [{ key: 'v', cards: [juku('one'), juku('two')] }], 'juku-sense.json': { two: [{ m: '1つ目', e: 'One {two}.', j: '{1}。' }, { m: '2つ目' }, { m: '3つ目', e: 'Three {two}.', j: '{3}。' }] } } },
};

describe('どのページも、表は同じ形', () => {
  it.each(PAGES)('%s：答えが2つ以上のカードは、どれも表の問いの最後に答えの数。上の行は出どころ・重要度・記録のようすの順', async (p) => {
    const c = await runPage(p, DATA[p] ? { data: DATA[p] as never } : {}), g = c.mod.page;
    c.st.mode = 'all';
    let multi = 0;
    for (const d of g.decks().filter((x) => !g.hidden(x))) {
      c.st.deckKey = d.key;
      c.today.buildQueue();
      c.screen.render();
      for (let i = 0; i < c.decks.curCards().length; i++) {
        c.st.allPos = i;
        c.screen.render();
        const card = c.today.curCard()!, n = g.senses(card).length, html = c.$('#card').innerHTML;
        const ask = [...document.querySelectorAll('#card .fcask')].map((e) => e.textContent).join('');
        if (n >= 2) {
          multi++;
          expect(ask, card.id).toMatch(new RegExp('（' + n + 'つ）$'));
        } else expect(ask, card.id).not.toMatch(/（\d+つ）$/);
        expect([...document.querySelectorAll('#card .fcid > *')].map((e) => e.className || 'where').join(' '), card.id).toMatch(/^(where )?(fcimp( a)? )?st$/);
        expect(html.indexOf('fcask') < html.indexOf('fcans') || !ask, card.id).toBe(true);   // 問いの1行は、答えの欄より前（表のいちばん下）
      }
    }
    expect(multi).toBeGreaterThan(0);
  });
  it('英語の和訳表現：表に出した例文の数を答えの数にする（今日評価しない意味の例文は表に出さない）', async () => {
    const c = await runPage('wabun', { data: DATA.wabun as never });
    const { faceHTML } = await import('../../src/cards/face');
    const card = c.mod.page.decks().find((d) => d.key === 'v')!.cards.find((x) => x.id === 'two')!, s = c.senses.senseCard(card)!;
    s.open = [true, false, true];
    const box = document.createElement('div');
    box.innerHTML = faceHTML(card, c.mod.page.face(card, s), s, '');
    expect([box.querySelectorAll('.fcqs li').length, box.querySelector('.fcask')?.textContent]).toEqual([2, 'それぞれ、色のついた部分の意味は？（2つ）']);
    s.open = [false, true, false];
    box.innerHTML = faceHTML(card, c.mod.page.face(card, s), s, '');
    expect([box.querySelectorAll('.fcqs li').length, box.querySelector('.fcask')?.textContent]).toEqual([1, '色のついた部分の意味は？']);
  });
  it.each(PAGES)('%s：ページの本体に、答えの数・上の行の組み立てを書かない（共通の関数が付ける）', (p) => {
    const s = scriptOf(p);
    expect(s).not.toMatch(/['"]つ）/);
    expect(s).not.toMatch(/class="(fcask|fcid|imp|impt)[ "]/);
    expect(s).not.toMatch(/\bleft: /);
  });
});
