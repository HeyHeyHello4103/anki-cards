import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 暗記カードの4ページの上のデッキの列は、同じ幅のボタンを横にスライドする形（src/lib/deckSlide.ts・deckSlide.css。2026-12-25 本人の希望）。
// どのページも共通の部品を読み、drawDecks の最後で呼ぶ。ページに前の並べ方（折り返す表）が残っていないことも確かめる
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'];
const read = (p: string) => readFileSync(new URL('../' + p + '/index.html', import.meta.url), 'utf8');

describe('暗記カードのデッキの列', () => {
  it.each(PAGES)('%s は deckSlidePage.ts を bridge.ts より前に読む', (p) => {
    const s = read(p);
    const a = s.indexOf('<script type="module" src="/src/lib/deckSlidePage.ts"></script>');
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(s.indexOf('/bridge.ts"></script>'));
  });

  it.each(PAGES)('%s は drawDecks の最後で slideDecks を呼ぶ', (p) => {
    const s = read(p);
    const i = s.indexOf('function drawDecks(){');
    const body = s.slice(i, s.indexOf('\n}\n', i));
    expect(body).toMatch(/\n {2}if \(window\.DeckSlide\) window\.DeckSlide\.slideDecks\(box\);/);
    // ボタンの中は「名前／全n枚　n%／今日 n」の3行
    expect(body).toContain(`'%</span>' + (n ? '<span class="dc">今日 `);
  });

  it.each(PAGES)('%s に前の並べ方（折り返す表・1つだけの列は全幅）が残っていない', (p) => {
    const s = read(p);
    expect(s).not.toMatch(/\.decks\{display:grid/);
    expect(s).not.toContain('.decks:has(> :only-child)');
  });
});
