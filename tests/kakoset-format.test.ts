import { describe, expect, it } from 'vitest';
import { inline } from '../src/kakoset/format';

describe('本文の下線部・斜体（英語の過去問の文字版）', () => {
  it('<u>…</u> は下線、<i>…</i> は斜体になる', () => {
    expect(inline('(a)<u>The air was a zoo.</u> And')).toBe('(a)<u>The air was a zoo.</u> And');
    expect(inline('the journal <i>Aerobiologia</i>, Paul')).toBe('the journal <i>Aerobiologia</i>, Paul');
  });
  it('下線部の中の改行・太字もそのまま', () => {
    expect(inline('<u>one\ntwo **b**</u>')).toBe('<u>one<br>two <strong>b</strong></u>');
  });
  it('閉じていないものや、ほかのタグは文字のまま', () => {
    expect(inline('a <u>b')).toBe('a &lt;u&gt;b');
    expect(inline('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
    expect(inline('<u onclick="x">y</u>')).toBe('&lt;u onclick=&quot;x&quot;&gt;y&lt;/u&gt;');
  });
});
