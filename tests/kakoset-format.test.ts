import { describe, expect, it } from 'vitest';
import { inline, panesOf, splitBooklet } from '../src/kakoset/format';
import { figItems } from '../src/kakoset/FigWin';
import { bookletPid, inkId, archId } from '../src/kakoset/inkStore';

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

describe('元の問題冊子と文字版（解くときは冊子を先に出す）', () => {
  const page = { label: 'ページ画像（問題冊子）', text: '出典：東京大学', images: ['data/img/a-p1.webp', 'data/img/a-p2.webp'] };
  const text = { label: '問題', text: '次の文章を読み、問ア〜カに答えよ。' };
  const fig = { label: '図（問題冊子の図）', text: '図の説明', images: ['data/img/a-1.png'] };
  const an = { label: '分析（Claude）', text: '分析' };
  const q = (sections: object[]) => panesOf({ id: 'a', sections }).q;

  it('両方あれば、冊子のページと文字版に分ける（分析は入らない）', () => {
    const r = splitBooklet(q([text, fig, an, page]));
    expect(r?.booklet.map((p) => p.label)).toEqual(['ページ画像（問題冊子）']);
    expect(r?.text.map((p) => p.label)).toEqual(['問題', '図（問題冊子の図）']);
    expect(r?.booklet[0].blocks.map((b) => 'fig' in b)).toEqual([true, false]); // ページが先、出典は下
    expect(figItems(r?.booklet ?? []).map((f) => f.path)).toEqual(['data/img/a-p1.webp', 'data/img/a-p2.webp']);
    expect(figItems(r?.text ?? []).map((f) => f.path)).toEqual(['data/img/a-1.png']);
  });
  it('どちらかしかない問題と、画像のないページの区切りは分けない（今までどおり全部出す）', () => {
    expect(splitBooklet(q([text, fig, an]))).toBeNull();
    expect(splitBooklet(q([page, an]))).toBeNull();
    expect(splitBooklet(q([text, { ...page, images: [] }]))).toBeNull();
  });
  it('冊子の書き込みは、文字版の書き込みやその前の回と別の場所', () => {
    const t = inkId('s1', 'todaichem-2009-1');
    const b = inkId('s1', bookletPid('todaichem-2009-1'));
    expect(new Set([t, b, archId(t, 1), archId(b, 1)]).size).toBe(4);
  });
});
