import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 精選漢文の語句の「読み」と「意味」を、重要語と同じ1つの答え（○×1つ）にする（本人の希望・2026-12-29。docs/KOBUN330.md）。
// 「漢文の語句じゅうようごと揃えれん？じゅうようごは読み方と意味で一個のカードだろうからそれに揃えて」
const page = readFileSync(new URL('../kobun330/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};

type Card = { id: string; kind: string; sec: string; sub?: string; ss: string[]; al: string };
type Deck = { key: string; cards: Card[] };
const CODE = [
  pick(/const KNUM = [^\n]*/),
  pick(/const KBY_OKU = \{[\s\S]*?\};/), pick(/const KBY_OKU_N = \{[^\n]*/), pick(/const kbyKata = [^\n]*/),
  pick(/function kbySplit\(s\)\{[\s\S]*?\n\}/), pick(/function kbyOku\(n, f\)\{[\s\S]*?\n\}/),
  pick(/const kbyRead = [^\n]*/), pick(/function kbyCards\(y\)\{[\s\S]*?\n\}/),
  pick(/const KB_KX = \{[\s\S]*?\n\};/), pick(/const KB_HIDE = [^\n]*/),
  pick(/function kbgOne\(ss\)\{[\s\S]*?\n\}/), pick(/function buildKanbun\(KB\)\{[\s\S]*?\n\}/),
].join('\n');
const build = (KB: unknown) => new Function('KB', 'const DECKS = [];\n' + CODE + '\nbuildKanbun(KB);\nreturn DECKS;')(KB) as Deck[];

// 本の中身はリポジトリに置かないので、形だけのデータで確かめる
const g = (id: string, sec: string, ...ss: string[]) => ({ id, sec, w: id, q: '', ss });
const KB = {
  k: [{ n: '1', sec: '否定形', p: '{不}〜', y: 'ず', k: '', m: '', x: [{ e: 'a', d: '', j: '', s: '' }] }],
  y: [{ n: '1', sec: '基本重要語', ch: '盍', r: [['なんゾ', 'どうして']], x: [] }],
  g: [
    g('fk01', '複合語', '読み　ヨミ', '意味　イミ・イミ2'),
    g('jr01', '重ねて読む語', '読み　ヨミ', '意味　イミ'),
    g('js001', '常識語・名数', '読み　ヨミ', '意味　①イミ ②イミ2'),
    g('dk01', '同訓異字', '甲　イミ', '乙　イミ'),
    g('wk01', '和漢異義語', '漢文　ヨミ　イミ', '日本語　イミ'),
  ],
  f: [{ id: 'sai-1', sec: '再読文字', p: '{未}ダ', q: '', ss: ['読み　ヨミ', '意味　イミ'] }],
};
const decks = build(KB);
const deck = (k: string) => decks.find((d) => d.key === k)!.cards;
const goku = (id: string) => deck('kbg').find((c) => c.id === 'kb-g-' + id)!;

describe('語句：読みと意味を1つの答えにする（kbgOne）', () => {
  it('「読み」「意味」の2つは、重要語と同じ「読み　意味」の1つにする（複合語・重ねて読む語・漢文常識語）', () => {
    expect(goku('fk01').ss).toEqual(['ヨミ　イミ・イミ2']);
    expect(goku('jr01').ss).toEqual(['ヨミ　イミ']);
    expect(goku('js001').ss).toEqual(['ヨミ　①イミ ②イミ2']);
    expect(deck('kby')[0].ss).toEqual(['なんゾ　どうして']);   // 重要語の形
    for (const c of [goku('fk01'), goku('jr01'), goku('js001'), deck('kby')[0]]) expect(c.al).toBe('読みと意味');
  });
  it('同訓異字と和漢異義語は、答えごとの○×のまま', () => {
    expect(goku('dk01').ss).toEqual(['甲　イミ', '乙　イミ']);
    expect(goku('wk01').ss).toEqual(['漢文　ヨミ　イミ', '日本語　イミ']);
    for (const c of [goku('dk01'), goku('wk01')]) expect(c.al).toBe('答え');
  });
  it('カードIDと区分は前と同じ（記録がそのまま続く）。ほかのデッキは変えない', () => {
    expect(deck('kbg').map((c) => c.id)).toEqual(['kb-g-fk01', 'kb-g-jr01', 'kb-g-js001', 'kb-g-dk01', 'kb-g-wk01']);
    expect([goku('js001').sec, goku('js001').sub]).toEqual(['漢文常識語', '漢文常識語（名数）']);
    expect(deck('kbfu')[0].ss).toHaveLength(2);
  });
  it('1つにしたカードは意味ごとの○×にならず（sensesOf が空）、カードの記録（kb-g-fk01）で出題する', () => {
    const sensesOf = new Function(pick(/function sensesOf\(c\)\{[\s\S]*?\n\}/) + '\nreturn sensesOf;')() as (c: Card) => string[];
    expect(sensesOf(goku('fk01'))).toEqual([]);
    expect(sensesOf(goku('dk01'))).toHaveLength(2);
  });
  it('答えの見出しはカードの al（重要語と同じ「読みと意味」）', () => {
    const body = pick(/\} else if \(c\.kind === "g"\) \{\n\s+head[\s\S]*?\} else \{/);
    expect(body).toContain('row(c.al, c.ss.map(esc).join("<br>"))');
  });
});
