import { describe, expect, it } from 'vitest';
import { descHead, descSummary, figAnchor } from '../src/lib/figAnchor';
import { panesOf } from '../src/kakoset/format';

describe('問題冊子の図の置き場所', () => {
  it('図の説明の段落があればその前、なければ「図1」の段落の後ろ', () => {
    expect(figAnchor(['前置き', '**［図1 の解説］**（図の題「図1」）…', '問1'])).toEqual({ index: 1, before: true });
    expect(figAnchor(['前置き', '図1のように…', '問1'])).toEqual({ index: 1, before: false });
    expect(figAnchor(['空欄［ ア ］に…'])).toBeNull();
  });
});

describe('文字での図の説明を開け閉めできる箱に', () => {
  it('段落の頭の［ ］から名前を取り、残りの文を返す', () => {
    expect(descHead('**［図1−1 の解説］**（図の題「図1−1　実験装置」）左右に…')).toEqual({
      name: '図1−1',
      head: '**［図1−1 の解説］**'.length,
      rest: '（図の題「図1−1　実験装置」）左右に…',
    });
    expect(descHead('［図3−1］上に灰色の帯の「天井」。')?.name).toBe('図3−1');
    expect(descHead('**［構造式の記入例 の解説］**（枠で囲まれた…）')?.name).toBe('構造式の記入例');
    // 名前の中に太字と数式があるもの
    expect(descHead('**［錯体** \\(\\boldsymbol{[\\mathrm{MA_{5}B}]}\\) **の八面体型構造の記入例 の解説］**（…）')?.name).toBe(
      '錯体 \\(\\boldsymbol{[\\mathrm{MA_{5}B}]}\\) の八面体型構造の記入例',
    );
    // ページの textContent（太字の ** がない）でも同じ
    expect(descHead('［図2 の解説］（図の題「図2」）左に大きな箱')?.rest).toBe('（図の題「図2」）左に大きな箱');
    expect(descSummary('図1−1')).toBe('図1−1 の文字での説明');
  });

  it('空欄や、文の途中の［図］は箱にしない', () => {
    expect(descHead('文中の［ ア ］〜［ キ ］に…')).toBeNull();
    expect(descHead('(5) 光源が左側にある場合［図3−2(A)］と…')).toBeNull();
    expect(descHead('［図1］')).toBeNull(); // 説明の文がないもの
  });

  it('過去問セット：問題文の中だけ箱にして、図はその前に置く', () => {
    const panes = panesOf({
      id: 'x',
      sections: [
        { label: '問題', text: '前置き\n\n**［図1 の解説］**（図の題「図1」）横軸 \\(x\\)\n\n**問1**　…' },
        { label: '図（問題冊子の図）', text: '問題冊子の図を切り抜いたもの。図の名前は問題文の［… の解説］と同じ。', images: ['data/img/x-1.png'] },
        { label: '分析', text: '**［図1 の解説］**のとおり…' },
      ],
    });
    expect(panes.q).toHaveLength(1);
    const b = panes.q[0].blocks;
    expect(b).toHaveLength(4);
    expect('fig' in b[1]).toBe(true);
    const html = 'html' in b[2] ? b[2].html : '';
    expect(html.startsWith('<details class="ks-figdesc"><summary>図1 の文字での説明</summary><p>（図の題「図1」）横軸 ')).toBe(true);
    expect(html).not.toContain('［図1 の解説］');
    expect(html).toContain('katex');
    // 分析の中の同じ書き方は箱にしない
    expect(JSON.stringify(panes.an)).not.toContain('ks-figdesc');
  });
});
