import { fitPages, pickBoxes, type PageNote, type PageSize } from './pageFit';

/** 点検した1ページ（読めなかったページは null） */
export type Checked = { size: PageSize; note: PageNote } | null;

/** 目で見て確かめたほうがよいわけ */
export const ODD = {
  err: '読めない',
  skew: '傾きを測れない',
  tilt: '傾きが大きい',
  gap: '端にすき間が残る',
  cut: '太めの縦の線を、紙の端の線として除いた',
  line: '離れた縦の線を、図の一部として残した',
  em: '字の大きさがほかのページと違う',
  small: '字が小さい',
  shape: '縦横比が変わっている',
} as const;
export type Odd = keyof typeof ODD;

/** 1つの問題のページを、直したあとの形で見て、おかしいかもしれないページを選ぶ（src/kakoset/PageCheck.tsx） */
export function oddPages(pages: Checked[]): Odd[][] {
  const sizes = pages.map((p) => p && p.size);
  const fits = fitPages(sizes);
  const boxes = pickBoxes(sizes);
  const ems = pages.flatMap((p) => (p?.size.em ? [p.size.em] : [])).sort((a, b) => a - b);
  const em = ems[ems.length >> 1] ?? 0;
  return pages.map((p, i) => {
    const f = fits[i];
    if (!p || !f) return ['err'];
    const out: Odd[] = [];
    const { size, note } = p;
    if (size.em && note.sure < 1.3) out.push('skew');
    if (Math.abs(size.rot) >= 2) out.push('tilt');
    if (Math.max(...note.gap) > 0.12) out.push('gap');
    if (size.tight && boxes[i] === size.box) out.push('line');
    else if (note.cut.some(([w, h]) => w > 4 && h > 24)) out.push('cut');
    if (size.em && Math.abs(size.em / em - 1) > 0.15) out.push('em');
    // 紙の幅を 1 としたときの字の大きさ（ふつうは 0.022〜0.036）
    if (size.em && (size.em * f.k) / size.w < 0.016) out.push('small');
    if (f.h > 2 || (size.em && f.h < 0.25 && pages.length > 1 && i < pages.length - 1)) out.push('shape');
    return out;
  });
}
