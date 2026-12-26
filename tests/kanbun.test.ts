import { describe, expect, it } from 'vitest';
import { KANBUN_CSS, kanbun, ruby } from '../src/lib/kanbun';
import { fmt } from '../src/kakoset/format';

describe('国語の文字版（ふりがな・漢文の訓点）', () => {
  it('ふりがなだけ ruby にし、表の区切りの ｜ はそのまま', () => {
    expect(ruby('｜汝《なんじ》と我')).toBe('<ruby>汝<rt>なんじ</rt></ruby>と我');
    expect(ruby('元素 ｜ H ｜ C')).toBe('元素 ｜ H ｜ C');
  });
  it('漢字・ふりがな・送り仮名・返り点を分ける', () => {
    const h = kanbun('舁《よ》シテ来《きた》シ[二]');
    expect(h).toContain('舁<span class="kb-r">よシテ</span>');
    expect(h).toContain('来<span class="kb-r">きたシ</span><span class="kb-k">二</span>');
    expect((h.match(/kb-c/g) ?? []).length).toBe(2);
  });
  it('傍線の記号を付け、長い送り仮名は字の送りを広げる', () => {
    const h = kanbun('<a>不[レ]</a>落ツルカト');
    expect(h).toMatch(/<span class="kb-u"><span class="kb-c"[^>]*>.(?:(?!kb-c).)*<span class="kb-l">a<\/span><\/span>/);
    expect((h.match(/kb-l"/g) ?? []).length).toBe(1);
    expect(h).toContain('style="height:2.1em">落');
  });
  it('句読点・一レ点・再読文字の左の読み・熟語をつなぐ線', () => {
    const h = kanbun('猶ホ{キ}[二]成スガ[一レ]鋼ヲ、窮[二‐]歴');
    expect(h).toContain('猶<span class="kb-r">ホ</span><span class="kb-m">キ</span><span class="kb-k">二</span>');
    expect(h).toContain('<span class="kb-k kb-2">一レ</span>');
    expect(h).toContain('鋼<span class="kb-r">ヲ</span><span class="kb-p">、</span>');
    expect(h).toContain('窮<span class="kb-k kb-h">二</span>');
    expect((h.match(/kb-c/g) ?? []).length).toBe(5);
  });
  it('会話のかぎかっこも1字分で出す', () => {
    const h = kanbun('曰ハク、「吾毎ニ[レ]見ユ。」');
    expect(h).toContain('<span class="kb-b">「</span>');
    expect(h).toContain('<span class="kb-b">」</span>');
    expect((h.match(/kb-c/g) ?? []).length).toBe(4);
    expect(kanbun('美名・尊爵')).toContain('<span class="kb-b">・</span>');
    expect(kanbun('母ヲ[一]」。吏')).toContain('<span class="kb-b">」<span class="kb-p">。</span></span>');
  });
  it('返り点がない熟語の線は、線だけを引く', () => {
    expect(kanbun('惟《た》[‐]只《だ》')).toContain('<span class="kb-r">た</span><span class="kb-k kb-n"></span>');
    expect(kanbun('窮[二‐]歴')).toContain('<span class="kb-k kb-h">二</span>');
  });
  it('空欄は四角の中に記号を入れる', () => {
    expect(kanbun('者ニ[一]、□《b》能')).toContain('<span class="kb-box">b</span>');
  });
  it('傍線は中の部品1つずつに引くので、どの部品も位置の基準になる（句の間の空白で、線がページの端まで伸びない）', () => {
    expect(kanbun('<a>堪フル　時人</a>')).toContain('<span class="kb-sp"></span>');
    for (const c of ['kb-c', 'kb-sp', 'kb-b', 'kb-box']) expect(KANBUN_CSS).toMatch(new RegExp(`\\.kanbun \\.${c}\\{[^}]*position:relative`));
  });
  it('```漢文 だけ縦書き。ほかの ``` は今までどおりの枠', () => {
    expect(fmt('前\n```漢文\n石\n```\n後')).toMatch(/^<p>前<\/p><div class="kanbun"[\s\S]*<p>後<\/p>$/);
    expect(fmt('```\nA<B\n```')).toBe('<pre class="ks-code">A&lt;B</pre>');
    expect(fmt('無<sub>レ</sub>所')).toBe('<p>無<sub>レ</sub>所</p>');
  });
});
