// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { closeCards } from './cards/harness';
import { runPage } from './cards/page';

// 漢文カードの読みはひらがなで出す（本人の希望・2026-12-31、句形 No.60 の「まタ〜ずや」を見て「ミスってるので修正」。docs/KOBUN330.md）。
// 本の書き方（ひらがな＝字の読み・カタカナ＝送り仮名）はデータに残し、画面だけひらがなにそろえる。訓点の送り仮名はカタカナのまま。
type Ex = { e: string; d: string; j: string; s: string; i?: number };
type Card = { id: string; kind: string; fr?: string; ss?: string[]; a?: string; memo?: string; y?: string; r?: string[][]; ref?: Card };
type Deck = { key: string; cards: Card[] };
type Fns = {
  buildKanbun: (KB: unknown) => Deck[];
  kanbunFace: (c: Card, sense: null) => { front: string; ans: string[] };
  kanbunRow: (c: Card, now: number) => string;
  kbHira: (s: string) => string;
  kbMemo: (s: string) => string;
};
const page = await runPage<Fns>('kobun330', { names: ['buildKanbun', 'kanbunFace', 'kanbunRow', 'kbHira', 'kbMemo'] });
const { buildKanbun: build, kanbunFace, kanbunRow, kbHira, kbMemo } = page.fns;
afterAll(closeCards);

// 本の中身はリポジトリに置かないので、形だけのデータで確かめる
const ex = (e: string): Ex => ({ e, d: 'かきくだし', j: 'やく', s: 'しゅってん' });
const KB = {
  k: [{ n: '1', sec: '詠嘆形', p: '{不}[二]{亦}タ〜[一]{乎}', y: 'まタ〜ずや', k: '亦た〜ずや', m: 'いみ', memo: '「いまダ」と読む。「ニ」を送る。', x: [ex('{不}[二]{亦}タ楽シカラ[一]{乎}')] },
    { n: '2', sec: '否定形', p: '{未}ダ[二]〜（セ）[一]', y: 'いまダ〜（セ）ず', k: '未だ〜（せ）ず', m: 'いみ' }],
  y: [{ n: '1', sec: '基本重要語', ch: '以', r: [['もつテ', '〜で'], ['ひきヰル', 'ひきいる']], memo: '「もつテ〜トなス」。何不（カフ）。', x: [{ i: 1, e: '{以}テ', d: '{以て}', j: 'やく', s: 'しゅってん' }] }],
  g: [{ id: 'fk01', sec: '複合語', w: '已矣乎', q: '読みと意味は？', ss: ['読み　やンヌルかな', '意味　いみ'] },
    { id: 'wk01', sec: '和漢異義語', w: '遠慮', q: '', ss: ['漢文　エンリヨ　いみ', '日本語　いみ'] }],
  f: [{ id: 'sai-1', sec: '再読文字', p: '{未}ダ[レ]〜（セ）', q: '', ss: ['読み　いまダ〜（セ）ず', '意味　いみ'] },
    { id: 'hen-1', sec: '返読文字', p: '有', q: '', ss: ['有　あリ（〜がある）'] },
    { id: 'oki-2', sec: '置き字', p: '於', q: '', a: '後の語に「ニ・ヲ・ヨリ」などを送る。', memo: '「おイテ」と読む用法もある。' }],
};
const decks = build(KB);
const deck = (k: string) => decks.find((d) => d.key === k)!.cards;

describe('読みをひらがなにする（kbHira・kbMemo）', () => {
  it('カタカナをひらがなにする（漢字・記号・〜はそのまま）', () => {
    expect(kbHira('まタ〜ずや')).toBe('また〜ずや');
    expect(kbHira('いまダ〜（セ）ず')).toBe('いまだ〜（せ）ず');
    expect(kbHira('AトシテB（セ）ざルハなシ')).toBe('AとしてB（せ）ざるはなし');
    expect(kbHira('ひきヰル')).toBe('ひきゐる');
  });
  it('ポイントの文は、ひらがなとカタカナが混ざった「…」だけ。カタカナだけ（送り仮名の「ニ」、音の「カフ」）はそのまま', () => {
    expect(kbMemo('「いまダ」と読む。「ニ」を送る。')).toBe('「いまだ」と読む。「ニ」を送る。');
    expect(kbMemo('何不（カフ）と「なんゾ〜ざル」')).toBe('何不（カフ）と「なんぞ〜ざる」');
    expect(kbMemo('動詞（すグ）の用法。「然則」はしからバすなはチ。')).toBe('動詞（すぐ）の用法。「然則」はしからばすなはち。');
    expect(kbMemo('「トカゲ」が原義。トカゲは皮膚の色が変わる（ひらがな）')).toBe('「トカゲ」が原義。トカゲは皮膚の色が変わる（ひらがな）');
  });
});

describe('どのデッキでも読みはひらがな、訓点はカタカナのまま', () => {
  it('句形：答えの面の句形の行は「また〜ずや」。上の訓点（亦タ）と例文の表はカタカナのまま', () => {
    const c = deck('kb')[0], f = kanbunFace(c, null), ans = f.ans.join('');
    expect(ans).toContain('また〜ずや　／　いみ');
    expect(ans).not.toContain('まタ');
    expect(ans).toContain('「いまだ」と読む。「ニ」を送る。');
    expect(f.front).toContain('タ');   // 例文の訓点の送り仮名
    expect(ans).toMatch(/亦.*タ/s);     // 句形の訓点の送り仮名
  });
  it('句形：一覧の行も「また〜ずや」', () => {
    expect(kanbunRow(deck('kb')[0], Date.now())).toContain('また〜ずや');
  });
  it('重要語：表は送り仮名つきの字（以テ・以ヰル）、答えの読みはひらがな（もつて・ひきゐる）。データの読みはカタカナのまま', () => {
    const ys = deck('kby');
    expect(ys.map((c) => c.fr)).toEqual(['{以}テ', '{以}ヰル']);
    expect(ys.map((c) => c.ss)).toEqual([['①もつて　〜で'], ['②ひきゐる　ひきいる']]);
    expect(ys[0].r).toEqual([['もつテ', '〜で'], ['ひきヰル', 'ひきいる']]);
    expect(ys[0].memo).toBe('「もつて〜となす」。何不（カフ）。');
  });
  it('重要語の例文：色のついた字の読みもひらがな', () => {
    expect(kanbunFace(deck('kbex')[0], null).ans.join('')).toContain('もつて　〜で');
  });
  it('語句：「読み」はひらがな。和漢異義語の音読み（エンリヨ）はそのまま', () => {
    const g = deck('kbg');
    expect(g.find((c) => c.id === 'kb-g-fk01')!.ss).toEqual(['やんぬるかな　いみ']);
    expect(g.find((c) => c.id === 'kb-g-wk01')!.ss).toEqual(['漢文　エンリヨ　いみ', '日本語　いみ']);
  });
  it('基礎：再読文字・返読文字の読みはひらがな。置き字の答えの「ニ・ヲ・ヨリ」を送る、はそのまま', () => {
    const f = deck('kbfu');
    expect(f[0].ss).toEqual(['読み　いまだ〜（せ）ず', '意味　いみ']);
    expect(f[1].ss).toEqual(['有　あり（〜がある）']);
    expect(f[2].a).toBe('後の語に「ニ・ヲ・ヨリ」などを送る。');
    expect(f[2].memo).toBe('「おいて」と読む用法もある。');
  });
});
