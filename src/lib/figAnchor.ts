/**
 * 問題冊子の図を、問題文のどこに置くか（本人の希望・2026-12-06「図の位置が下で統一なので、元の問題の位置か、
 * 図1のように示された行の終わりなどに見やすく置いてほしい」）。羅針盤のページ（src/rashinban/run.ts）と過去問セット
 * （src/kakoset/format.ts）で同じ決め方をする。
 *
 * 羅針盤の問題文には、図があった場所に図の説明の段落（「［図1−1］…」「**［図1 の解説］**…」「**［構造式の例 の解説］**…」）がある
 * （空欄の「［ ア ］」は図ではないので、［ ］の中に「図」か「の解説」があるものだけ）。
 *   1. その段落があれば、その前に図を置く（元の問題の位置）
 *   2. なければ「図1」「図 2-3」のように図を示した最初の段落の後ろ
 *   3. それもなければ「図」と書いた最初の段落の後ろ（「図形」は除く）
 *   どれもなければ置き場所なし（今までどおり問題文の下）
 * 段落が「［図1］」という印だけ（説明の文がない）なら、図を置いたあとその段落は消す（図の下に印だけが残らないように。2006年度以前の物理）
 */
const DESC = /［[^］\n]*(?:図|の解説)[^］\n]*］/;
const NUMBERED = /図\s*[0-9０-９]/;
const ANY = /図(?!形)/;

export type Anchor = { index: number; before: boolean };

/** 段落の文の並びから、図を置く場所を探す */
export function figAnchor(paras: string[]): Anchor | null {
  let i = paras.findIndex((p) => DESC.test(p));
  if (i >= 0) return { index: i, before: true };
  i = paras.findIndex((p) => NUMBERED.test(p));
  if (i >= 0) return { index: i, before: false };
  i = paras.findIndex((p) => ANY.test(p));
  return i >= 0 ? { index: i, before: false } : null;
}

/** 図の説明の段落の位置（図が何枚かに分かれているとき、1枚ずつ置くのに使う） */
export function descIndexes(paras: string[]): number[] {
  return paras.flatMap((p, i) => (DESC.test(p) ? [i] : []));
}

/** 図のあった場所の印だけの段落か（「［図1］」「［図2・図3］」）。「［図：棒グラフ…］」のように中で説明しているものは違う */
const MARK = /^\s*(?:\*\*)?［[^］：:\n]{0,24}図[^］：:\n]{0,24}］(?:\*\*)?\s*$/;

export const isFigMark = (text: string) => MARK.test(text);

/**
 * 図の説明の段落（文字で図を説明したもの）を、開け閉めできる箱にする（本人の希望・2026-12-06「文字での図の説明を開け閉めできるように」）。
 * 段落の頭が［図1−1］・**［図1 の解説］**・**［構造式の記入例 の解説］** などのときだけ。箱の見出しに出す名前（「図1−1」「構造式の記入例」）と、
 * 頭の［ ］を除いた残りの文を返す。羅針盤のページ（textContent。太字の ** はない）と過去問セット（元の文）の両方で使う。
 */
const DESC_HEAD = /^\s*(?:\*\*)?［([^］\n]*(?:図|の解説)[^］\n]*)］(?:\*\*)?/;

export function descHead(text: string): { name: string; head: number; rest: string } | null {
  const m = DESC_HEAD.exec(text);
  if (!m) return null;
  const rest = text.slice(m[0].length).replace(/^\s+/, '');
  if (!rest) return null;
  const name = m[1].replace(/\*\*/g, '').replace(/\s*の解説$/, '').replace(/\s+/g, ' ').trim();
  return { name, head: m[0].length, rest };
}

/** 箱の見出しの文 */
export const descSummary = (name: string) => `${name} の文字での説明`;
