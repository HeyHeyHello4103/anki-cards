import katex from 'katex';
import 'katex/contrib/mhchem';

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

const plain = (t: string) =>
  esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');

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

function paras(t: string): string {
  const s = t.trim();
  if (!s) return '';
  return s
    .split(/\n{2,}/)
    .map((p) => `<p>${inline(p)}</p>`)
    .join('');
}

/** 本文（段落と ``` の枠） */
export function fmt(s: unknown): string {
  if (!s) return '';
  const parts = String(s)
    .replace(/\r\n?/g, '\n')
    .split(/(?:^|\n)```[^\n]*\n([\s\S]*?)\n```(?=\n|$)/);
  return parts.map((x, i) => (i % 2 ? `<pre class="ks-code">${esc(x)}</pre>` : paras(x))).join('');
}

export type Section = { label?: string; text?: string; figure?: string; images?: string[]; alt?: string };
export type Entry = { id: string; title?: string; source?: string; sections?: Section[] };
export type Tab = 'q' | 'sol' | 'an';
/** cls：brief＝分析から取り出した略解、note＝分析・メモなど（羅針盤と同じ見分け方） */
export type Pane = { label: string; html: string; svg: string | null; images: string[]; alt: string; cls: '' | 'brief' | 'note' };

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

function pane(label: string, text: string, x: Section | null, brief = false): Pane {
  const fig = x && typeof x.figure === 'string' && /^\s*<svg[\s>]/i.test(x.figure) ? x.figure : null;
  return {
    label,
    html: fmt(text),
    // 図（SVG）は <img> に入れて出す（中のスクリプトは動かない）
    svg: fig ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fig) : null,
    images: x && Array.isArray(x.images) ? x.images.filter(safeImage) : [],
    alt: (x && x.alt) || label + 'の図',
    cls: brief ? 'brief' : NOTE_RE.test(label) ? 'note' : '',
  };
}

/** 問題・解答・分析のタブに分ける（羅針盤の renderDetail と同じ分け方） */
export function panesOf(e: Entry): Record<Tab, Pane[]> {
  const panes: Record<Tab, Pane[]> = { q: [], sol: [], an: [] };
  const briefs: Pane[] = [];
  for (const x of Array.isArray(e.sections) ? e.sections : []) {
    const label = String(x.label || '本文');
    const t = tabOf(label);
    if (t === 'an' && hasBrief(x.text)) {
      const sp = splitBrief(x.text);
      briefs.push(pane('略解（' + label.replace(/（[^）]*）/g, '') + 'より）', sp.brief, null, true));
      panes.an.push(pane(label, sp.rest + '\n\n（この分析にあった略解は「解答」タブにあります）', x));
    } else panes[t].push(pane(label, String(x.text ?? ''), x));
  }
  panes.sol = briefs.concat(panes.sol);
  return panes;
}
