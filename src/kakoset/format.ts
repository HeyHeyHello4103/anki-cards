import katex from 'katex';
import 'katex/contrib/mhchem';
import { kanbun, ruby } from '../lib/kanbun';
import { descHead, descIndexes, descSummary, figAnchor, isFigMark } from '../lib/figAnchor';

/**
 * 羅針盤の本文（sections の text）を HTML にする。書き方は羅針盤のページ（rashinban/index.html の esc・inline・paras・fmt）と同じ：
 * - 数式は \( \)・\[ \]・$ $・$$ $$（羅針盤は MathJax、ここは KaTeX。2026-12-06 に全958題・約10万個の数式が KaTeX で描けることを確かめた）
 * - **太字**、改行はそのまま改行、空行で段落、``` で囲んだ部分は等幅の枠
 * 区切りの分け方（問題・解答・分析のタブ、分析の中の略解を解答へ）も羅針盤と同じ。
 */

export function esc(s: unknown): string {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

const TAG_RE = /&lt;(u|i|sub)&gt;([\s\S]*?)&lt;\/\1&gt;/g;

const plain = (t: string) =>
  ruby(
    esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // 英語の過去問の文字版の下線部 <u>…</u> と斜体 <i>…</i>（羅針盤のページと同じ）。下線の中に斜体があるので2回かける
    .replace(TAG_RE, '<$1>$2</$1>')
    .replace(TAG_RE, '<$1>$2</$1>'),
  ).replace(/\n/g, '<br>');

const MATH_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$]+?\$)/g;

function tex(m: string): string {
  const display = m.startsWith('$$') || m.startsWith('\\[');
  const src = m.startsWith('$$') || m.startsWith('\\[') || m.startsWith('\\(') ? m.slice(2, -2) : m.slice(1, -1);
  // 赤は使わない（本人の希望）。描けない式は、書いたままの文字で出す
  return katex.renderToString(src, { displayMode: display, throwOnError: false, errorColor: 'currentColor', strict: 'ignore', output: 'html' });
}

/** 1行の中（数式と太字） */
export function inline(s: unknown): string {
  const str = String(s ?? '');
  let out = '';
  let last = 0;
  MATH_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MATH_RE.exec(str))) {
    out += plain(str.slice(last, m.index)) + tex(m[0]);
    last = MATH_RE.lastIndex;
  }
  return out + plain(str.slice(last));
}

/** 本文を段落（と ``` の枠）ごとに分ける。raw は元の文（図の置き場所を探すのに使う。枠は空） */
export function parts(s: unknown): { raw: string; html: string }[] {
  if (!s) return [];
  const segs = String(s)
    .replace(/\r\n?/g, '\n')
    .split(/(?:^|\n)```([^\n]*)\n([\s\S]*?)\n```(?=\n|$)/);
  const out: { raw: string; html: string }[] = [];
  segs.forEach((x, i) => {
    if (i % 3 === 1) return; // ``` の後ろの名前（漢文 など）
    if (i % 3 === 2) {
      // ```漢文 は訓点つきの縦書き（src/lib/kanbun.ts）
      out.push({ raw: '', html: segs[i - 1].trim() === '漢文' ? kanbun(x) : `<pre class="ks-code">${esc(x)}</pre>` });
      return;
    }
    const t = x.trim();
    if (!t) return;
    for (const p of t.split(/\n{2,}/)) out.push({ raw: p, html: `<p>${inline(p)}</p>` });
  });
  return out;
}

/** 本文（段落と ``` の枠） */
export function fmt(s: unknown): string {
  return parts(s)
    .map((p) => p.html)
    .join('');
}

export type Section = { label?: string; text?: string; figure?: string; images?: string[]; alt?: string };
export type Entry = { id: string; title?: string; source?: string; sections?: Section[] };
export type Tab = 'q' | 'sol' | 'an';
/** 問題の見せ方：booklet＝元の問題冊子のページ画像、text＝文字に起こしたもの */
export type QView = 'booklet' | 'text';
/** 図：svg は data: の URL（羅針盤の figure）、images は data/img/… の図 */
export type Fig = { svg: string | null; images: string[]; alt: string };
export type Block = { html: string } | { fig: Fig };
/** cls：brief＝分析から取り出した略解、note＝分析・メモなど（羅針盤と同じ見分け方） */
export type Pane = { label: string; blocks: Block[]; cls: '' | 'brief' | 'note' };

const AN_RE = /分析/;
const NOTE_RE = /分析|メモ|方針|感想|アドバイス|注意/;
const SOL_RE = /解答|解法|解説|略解/;
const BRIEF_RE = /^・\*\*(要となる式・結果|答え一覧)\*\*/;

/** 区切りをどのタブに出すか（羅針盤と同じ） */
export function tabOf(label: string): Tab {
  if (SOL_RE.test(label)) return 'sol';
  if (AN_RE.test(label)) return 'an';
  if (/問題|図/.test(label)) return 'q';
  return 'an';
}

const hasBrief = (t: unknown) =>
  String(t ?? '')
    .split('\n')
    .some((l) => BRIEF_RE.test(l));

/** 分析の本文から Claude の略解の段落（「・**要となる式・結果**」「・**答え一覧**」から次の「・**」まで）を取り出す */
export function splitBrief(text: unknown): { rest: string; brief: string } {
  const keep: string[] = [];
  const brief: string[] = [];
  let inBrief = false;
  for (const l of String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')) {
    if (BRIEF_RE.test(l)) {
      inBrief = true;
      brief.push(l);
      continue;
    }
    if (inBrief && (/^・\*\*/.test(l) || !l.trim())) inBrief = false;
    (inBrief ? brief : keep).push(l);
  }
  return { rest: keep.join('\n'), brief: brief.join('\n') };
}

const SAFE_IMG = /^data\/[A-Za-z0-9._/-]+\.(png|jpe?g|webp|gif|svg)$/i;
export const safeImage = (p: unknown): p is string => typeof p === 'string' && SAFE_IMG.test(p) && !p.includes('..');

function figOf(label: string, x: Section | null): Fig | null {
  if (!x) return null;
  const fig = typeof x.figure === 'string' && /^\s*<svg[\s>]/i.test(x.figure) ? x.figure : null;
  const images = Array.isArray(x.images) ? x.images.filter(safeImage) : [];
  if (!fig && !images.length) return null;
  return {
    // 図（SVG）は <img> に入れて出す（中のスクリプトは動かない）
    svg: fig ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fig) : null,
    images,
    alt: x.alt || label + 'の図',
  };
}

/** 問題文の中の、文字での図の説明の段落は、開け閉めできる箱にする（はじめは閉じる。src/lib/figAnchor.ts の descHead） */
function foldDesc(p: { raw: string; html: string }): string {
  const d = descHead(p.raw);
  if (!d) return p.html;
  return `<details class="ks-figdesc"><summary>${inline(descSummary(d.name))}</summary><p>${inline(d.rest)}</p></details>`;
}

function pane(label: string, text: string, x: Section | null, brief = false): Pane {
  const fold = tabOf(label) === 'q' && /^問題/.test(label);
  const blocks: Block[] = parts(text).map((p) => ({ html: fold ? foldDesc(p) : p.html }));
  const fig = figOf(label, x);
  if (fig) blocks.push({ fig });
  return { label, blocks, cls: brief ? 'brief' : NOTE_RE.test(label) ? 'note' : '' };
}

/**
 * 「図（問題冊子の図）」の図を、問題文の中の図があった場所へ移す（src/lib/figAnchor.ts）。置けなければ null。
 * 図が何枚かに分かれていて、図の説明の段落が同じ数以上あれば、1枚ずつその前に置く。
 */
function placeFigure(problem: { raw: string; html: string }[], blocks: Block[], fig: Fig): Block[] | null {
  const raws = problem.map((p) => p.raw);
  const at = figAnchor(raws);
  if (!at || blocks.length !== problem.length) return null;
  const inserts = new Map<number, Fig[]>();
  const add = (i: number, f: Fig) => inserts.set(i, [...(inserts.get(i) ?? []), f]);
  const descs = descIndexes(raws);
  if (!fig.svg && fig.images.length > 1 && descs.length >= fig.images.length)
    fig.images.forEach((img, k) => add(descs[k], { svg: null, images: [img], alt: fig.alt }));
  else add(at.before ? at.index : at.index + 1, fig);
  const out: Block[] = [];
  problem.forEach((_, i) => {
    for (const f of inserts.get(i) ?? []) out.push({ fig: f });
    if (inserts.has(i) && isFigMark(raws[i])) return; // 印だけの段落（［図1］）は、図を置いたら出さない
    out.push(blocks[i]);
  });
  for (const f of inserts.get(problem.length) ?? []) out.push({ fig: f });
  return out;
}

/** 元の問題冊子のページ画像の区切り（阪大・名大・東北大の物理と同じ名前「ページ画像（問題冊子）」） */
export const isBooklet = (p: Pane) => /^ページ画像/.test(p.label) && p.blocks.some((b) => 'fig' in b);

/**
 * 問題タブを、問題冊子のページ画像と文字版に分ける。両方ある問題だけ（どちらかしかなければ null で、今までどおり全部出す）。
 * 解くときは元の冊子を先に出す（本人の希望・2026-12-22「問題解くときは普通に文字起こししてないやつの方がいい」）
 */
export function splitBooklet(q: Pane[]): Record<QView, Pane[]> | null {
  // 冊子はページを先に、出典の文はその下に
  const booklet = q.filter(isBooklet).map((p) => ({ ...p, blocks: [...p.blocks.filter((b) => 'fig' in b), ...p.blocks.filter((b) => 'html' in b)] }));
  const text = q.filter((p) => !isBooklet(p));
  return booklet.length && text.some((p) => /^問題/.test(p.label)) ? { booklet, text } : null;
}

/** 問題がページ画像だけで、文字版のない問題（阪大・名大・東北大の物理） */
export const isPageOnly = (q: Pane[]) => q.some(isBooklet) && !q.some((p) => /^問題/.test(p.label));

/** 問題・解答・分析のタブに分ける（羅針盤の renderDetail と同じ分け方）。問題冊子の図は問題文の中へ */
export function panesOf(e: Entry): Record<Tab, Pane[]> {
  const panes: Record<Tab, Pane[]> = { q: [], sol: [], an: [] };
  const briefs: Pane[] = [];
  let problem: { pane: Pane; parts: { raw: string; html: string }[] } | null = null;
  for (const x of Array.isArray(e.sections) ? e.sections : []) {
    const label = String(x.label || '本文');
    const t = tabOf(label);
    if (t === 'an' && hasBrief(x.text)) {
      const sp = splitBrief(x.text);
      briefs.push(pane('略解（' + label.replace(/（[^）]*）/g, '') + 'より）', sp.brief, null, true));
      panes.an.push(pane(label, sp.rest + '\n\n（この分析にあった略解は「解答」タブにあります）', x));
      continue;
    }
    const fig = t === 'q' && /図/.test(label) ? figOf(label, x) : null;
    if (fig && problem) {
      const placed = placeFigure(problem.parts, problem.pane.blocks, fig);
      if (placed) {
        problem.pane.blocks = placed;
        problem = null; // 2つ目の図の区切りがあれば、今までどおり下に出す
        continue;
      }
    }
    const p = pane(label, String(x.text ?? ''), x);
    if (t === 'q' && !problem && /^問題/.test(label) && !figOf(label, x)) problem = { pane: p, parts: parts(x.text) };
    panes[t].push(p);
  }
  panes.sol = briefs.concat(panes.sol);
  return panes;
}
