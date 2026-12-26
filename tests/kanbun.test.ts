import { describe, expect, it } from 'vitest';
import { kanbun, ruby } from '../src/lib/kanbun';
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
    expect(h).toContain('<span class="kb-u"><span class="kb-l">a</span>');
    expect(h).toContain('style="height:2.1em">落');
  });
  it('```漢文 だけ縦書き。ほかの ``` は今までどおりの枠', () => {
    expect(fmt('前\n```漢文\n石\n```\n後')).toMatch(/^<p>前<\/p><div class="kanbun"[\s\S]*<p>後<\/p>$/);
    expect(fmt('```\nA<B\n```')).toBe('<pre class="ks-code">A&lt;B</pre>');
    expect(fmt('無<sub>レ</sub>所')).toBe('<p>無<sub>レ</sub>所</p>');
  });
});
