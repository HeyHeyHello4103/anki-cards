import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { check } from '../tools/kobun330-data.mjs';

// 古文単語330 復習カード（kobun330/。docs/KOBUN330.md）
const page = fs.readFileSync(new URL('../kobun330/index.html', import.meta.url), 'utf8');

describe('古文単語330 復習カード：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-kobun330"）', () => {
    expect(page).toContain('<script type="text/x-kobun330" id="app">');
    expect(page).toContain('src="/src/kobun330/bridge.ts"');
  });
  it('カードの中身は平文のファイルから読まない（data.bin を bridge.ts が開く）', () => {
    expect(page).not.toMatch(/fetch\((TANGO_URL|FUROKU_URL|"words\.json"|"furoku\.json")\)/);
    expect(page).toContain('window.K330.words');
    expect(page).toContain('window.K330.furoku');
  });
  it('記録のキーと保存先の名前はアーティファクト版と同じ', () => {
    expect(page).toContain('LSKEY = "kobun330-cards-v1"');
    expect(page).toContain('"/k330-srs-" + i');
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
