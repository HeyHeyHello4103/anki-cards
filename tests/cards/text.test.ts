import { describe, expect, it } from 'vitest';
import { mark, plain, splitSenses } from '../../src/cards/text';

// カードの文字の書き方（src/cards/text.ts）
describe('mark', () => {
  it('{ } の中に色を付け、ほかの文字は HTML にしない', () => {
    expect(mark('I {take after} <my> {dad}.')).toBe('I <em>take after</em> &lt;my&gt; <em>dad</em>.');
    expect(mark('{<b>}')).toBe('<em>&lt;b&gt;</em>');
    expect(mark('とじない{かっこ')).toBe('とじない{かっこ');
  });
});

describe('plain', () => {
  it('{ } を外す。書いていなければ空', () => {
    expect([plain('I {take after} my {dad}.'), plain('そのまま'), plain(''), plain(null), plain(undefined)]).toEqual(['I take after my dad.', 'そのまま', '', '', '']);
  });
});

describe('splitSenses（意味ごとに分ける）', () => {
  it.each([
    ['利益', ['利益']],
    ['', []],
    ['名 本（紙（の）；冊子）；予約', ['名 本（紙（の）；冊子）', '名 予約']],
    ['a）；b；c', ['a）', 'b', 'c']],
    ['名 本；予約', ['名 本', '名 予約']],
    ['名 本；他 予約する', ['名 本', '他 予約する']],
    ['名 本 他 予約する；記入する', ['名 本', '他 予約する', '他 記入する']],
    ['自・他 動く；動かす', ['自・他 動く', '自・他 動かす']],
    ['①かわいい②かわいそうだ', ['①かわいい', '②かわいそうだ']],
    ['形 ①大きい②高い', ['形 ①大きい', '形 ②高い']],
    ['（…に；…を）与える；渡す', ['（…に；…を）与える', '渡す']],
    ['手に入れる、得る; 買う', ['手に入れる、得る', '買う']],
    ['名\u3000犬；', ['名\u3000犬']],
    ['助かる；助手', ['助かる', '助手']],   // 「助」のあとに空きがなければ品詞ではない
    ['とじない）かっこ；次', ['とじない）かっこ', '次']],
  ])('%s', (text, want) => {
    expect(splitSenses(text)).toEqual(want);
    expect(splitSenses(text)).toBe(splitSenses(text));   // 2回目は前の答え
  });
});
