// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { closeCards, htmlOf } from './cards/harness';
import { runPage } from './cards/page';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { check, checkKanbun } from '../tools/kobun330-data.mjs';

// 古文・漢文 復習カード（kobun330/。古文単語330と精選漢文。docs/KOBUN330.md）
const page = htmlOf('kobun330');
afterEach(closeCards);

describe('古文単語330 復習カード：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-kobun330"）', () => {
    expect(page).toContain('<script type="text/x-kobun330" id="app">');
    expect(page).toContain('src="/src/kobun330/bridge.ts"');
  });
  it('カードの中身は平文のファイルから読まない（data.bin を bridge.ts が開く）', () => {
    expect(page).not.toMatch(/fetch\(|\.json"/);
    expect(page).toContain('window.K330.words');
    expect(page).toContain('window.K330.furoku');
  });
  it('案内の欄と、勉強ホームへ戻るリンクがある', () => {
    expect(page).toContain('id="sync"');
    expect(page).toContain('<a class="home" href="../">');
  });
});

describe('古文単語330 復習カード：データの確かめ', () => {
  const word = (n: number, extra = {}) => ({ n, w: '語' + n, c: 1, m: ['意味'], e: [], r: [], x: [], ...extra });
  const fu = (id: string, extra = {}) => ({ id, sec: '和歌の修辞', h: '枕詞', ...extra });
  it('正しい形なら枚数を返す', () => {
    expect(check([word(1), word(2, { r: [['', '関連', '形', ['意味'], 0]], x: [[0, '例', '出典', '訳']] })], [fu('k330-fu-a'), fu('k330-fu-b', { ss: ['1', '2'] })])).toEqual({
      words: 2,
      furoku: 2,
    });
  });
  it('番号の重なり・章の範囲外・付録のIDの重なりや形の違いは止める', () => {
    expect(() => check([word(1), word(1)], [])).toThrow();
    expect(() => check([word(1, { c: 6 })], [])).toThrow();
    expect(() => check([word(1, { x: [[0, '例', '出典', '訳']] })], [])).toThrow();
    expect(() => check([word(1)], [fu('k330-fu-a'), fu('k330-fu-a')])).toThrow();
    expect(() => check([word(1)], [fu('fu-a')])).toThrow();
  });
});

describe('精選漢文：ページ', () => {
  it('カードは data.bin の kanbun から作り、古文とは別の「漢文」に並べる。記録のキーはアーティファクト版と同じ', async () => {
    const c = await runPage<{ rows: () => { label: string; items: { key: string }[] }[] }>('kobun330', { names: ['rows'] });
    expect(c.fns.rows().map((r) => [r.label, r.items.map((d) => d.key)])).toEqual([['古文', ['k330', 'k330ex', 'k330fu', 'k330bp']], ['漢文', ['kb', 'kby', 'kbg', 'kbex', 'kbfu']]]);
    const ids = (dk: string) => c.decks.cardsOf(dk).slice(0, 2).map((x) => x.id);
    expect(['k330', 'k330ex', 'k330fu', 'k330bp'].map(ids)).toEqual([['k330-001', 'k330-001r1'], ['k330-e001-1', 'k330-e002-1'], ['k330-fu-1'], ['k330-fu-bp-1']]);
    // 重要語は読みごとに分けた（2026-12-18）。意味ごとの記録のキー（kb-y02~s0）は前と同じ
    expect(['kb', 'kby', 'kbg', 'kbfu'].map(ids)).toEqual([['kb-e001-1', 'kb-e002-1'], ['kb-y01', 'kb-y02~g0'], ['kb-g-fk0', 'kb-g-fk1'], ['kb-f-sai-0', 'kb-f-sai-1']]);
    expect([0, 1].map((i) => c.mod.page.senseKey(c.decks.cardsOf('kby')[1], i))).toEqual(['kb-y02~s0', 'kb-y02~s1']);
    expect(c.decks.cardsOf('kb').every((x) => x._kb)).toBe(true);
    expect(c.decks.cardsOf('k330').some((x) => x._kb)).toBe(false);
  });
  it('漢文の組み版のクラス名は、キーの目印（.kb）・古文の見出し語（.kw）とぶつからない', () => {
    expect(page).toContain('<span class="kbs">');
    expect(page).not.toContain('<span class="kb">');
    expect(page).not.toContain('<span class="kw">');
    expect(page).not.toMatch(/box\("kk"/);
  });
});

describe('精選漢文：データの確かめ', () => {
  const kb = (extra = {}) => ({
    k: [{ n: '1', sec: '否定形', p: '{不}[レ]〜', y: '〜ず', k: '〜ず', m: '〜しない', x: [{ e: '不[レ]知', d: '知らず', j: '知らない', s: '論語' }] }, { n: '1r1', sec: '否定形', p: '非', y: 'あらず', k: '非ず', m: 'ではない' }],
    y: [{ n: '1', ch: '可', sec: '基本重要語', r: [['べシ', 'できる'], ['べシ', 'よい']], x: [{ i: 2, e: '可', d: '可なり', j: 'よい', s: '論語' }] }],
    g: [{ id: 'fk01', sec: '複合語', w: '以為', q: '読みと意味は？', ss: ['おもへラク', '思うことには'] }],
    f: [{ id: 'sai-1', sec: '再読文字', p: '{未}ダ', q: '読みは？', ss: ['いまダ〜ず', 'まだ〜しない'] }],
    ...extra,
  });
  it('正しい形なら枚数を返す', () => {
    expect(checkKanbun(kb())).toEqual({ k: 2, y: 1, g: 1, f: 1 });
  });
  it('番号・IDの重なり、用法の範囲外、空の部分は止める', () => {
    const base = kb();
    expect(() => checkKanbun(kb({ k: [base.k[0], base.k[0]] }))).toThrow();
    expect(() => checkKanbun(kb({ y: [{ ...base.y[0], x: [{ ...base.y[0].x[0], i: 3 }] }] }))).toThrow();
    expect(() => checkKanbun(kb({ g: [base.g[0], base.g[0]] }))).toThrow();
    expect(() => checkKanbun(kb({ f: [] }))).toThrow();
    expect(() => checkKanbun(kb({ k: [{ ...base.k[0], n: 'No.1' }] }))).toThrow();
  });
});
