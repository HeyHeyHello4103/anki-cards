import { decrypt } from './kke1';
import { descHead, descIndexes, descSummary, figAnchor, isFigMark } from '../lib/figAnchor';
import { addKanbunCss, kanbun } from '../lib/kanbun';
import { openZoomFrom } from '../lib/zoom';
import { wireHomeLink } from '../lib/homeLink';

/**
 * 受験の羅針盤（rashinban/index.html）のデータの読み込み口。
 *
 * ページの本体はアーティファクト版と同じで、fetch('data/index.json') などで data/… を読み、
 * 図は <img src="data/img/…"> を innerHTML で入れる。サイトでは data/… を暗号化して
 * enc/data/….bin に置いているので、ここで fetch と innerHTML の両方を差し替え、取ってきて復号した中身を渡す。
 */

const SAFE = /^data\/[A-Za-z0-9._/-]+$/;
const TYPES: Record<string, string> = {
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

export const isDataPath = (p: string) => SAFE.test(p) && !p.includes('..');
export const encPath = (p: string) => 'enc/' + p + '.bin';

/** innerHTML に入れる HTML の src="data/…" を data-rsrc="data/…" に置き換える（置き換えたら true） */
export function holdImages(html: string): { html: string; held: boolean } {
  let held = false;
  const out = html.replace(/ src="(data\/[A-Za-z0-9._/-]+)"/g, (m, p: string) => {
    if (!isDataPath(p)) return m;
    held = true;
    return ' data-rsrc="' + p + '"';
  });
  return { html: out, held };
}

/**
 * 問題タブの「図（問題冊子の図）」の図を、問題文の中の図があった場所へ移す（本人の希望・2026-12-06。決め方は src/lib/figAnchor.ts）。
 * ページ本体（アーティファクト版）は図を問題文の下にまとめて出すので、出したあとでサイトだけ並べ替える。図をすべて移した区切りは消す。
 */
export function relocateFigures(root: Element) {
  root.querySelectorAll('[data-dpanel="q"]').forEach((panel) => {
    const secs = [...panel.querySelectorAll<HTMLElement>('section.sec')];
    const title = (sec: Element) => sec.querySelector('.sec-h')?.textContent ?? '';
    const problem = secs.find((sec) => /^問題/.test(title(sec)) && !sec.querySelector('img.fig'));
    const body = problem?.querySelector<HTMLElement>('.sec-b');
    if (!problem || !body) return;
    for (const sec of secs) {
      if (sec === problem || !/図/.test(title(sec))) continue;
      const imgs = [...sec.querySelectorAll<HTMLImageElement>('img.fig')];
      const paras = [...body.children];
      const raws = paras.map((el) => (el.tagName === 'P' ? (el.textContent ?? '') : ''));
      const at = figAnchor(raws);
      if (!imgs.length || !at) continue;
      const descs = descIndexes(raws);
      imgs.forEach((img, k) => {
        img.style.marginBottom = '14px';
        // 図が何枚かあって図の説明の段落が同じ数以上あれば1枚ずつ、そうでなければまとめて1か所に
        if (imgs.length > 1 && descs.length >= imgs.length) paras[descs[k]].before(img);
        else if (at.before) paras[at.index].before(img);
        else (k === 0 ? paras[at.index] : imgs[k - 1]).after(img);
      });
      // 印だけの段落（［図1］）は、図を置いたら消す
      paras.forEach((el, i) => {
        if (isFigMark(raws[i]) && el.previousElementSibling?.matches('img.fig')) el.remove();
      });
      if (!sec.querySelector('img.fig')) sec.remove();
      break; // 図の区切りは1つ目だけ移す（2つ目からは今までどおり下）
    }
  });
}

const FOLD_CSS = `
details.rs-figdesc{margin:10px 0 0;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.sec-b>details.rs-figdesc:first-child{margin-top:0}
details.rs-figdesc+p{margin-top:10px}
details.rs-figdesc>summary{cursor:pointer;padding:6px 12px;font-family:var(--font-ui);font-size:14px;line-height:1.6;color:var(--muted)}
details.rs-figdesc[open]>summary{border-bottom:1px solid var(--line)}
details.rs-figdesc>p{padding:10px 14px 12px;font-size:15px;line-height:1.85}`;

/** 段落の頭から n 文字（textContent で数えて）を消し、空になった頭の要素と改行も消す */
function dropHead(p: Element, n: number) {
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let left = n;
  for (let t = walker.nextNode() as Text | null; t && left > 0; t = walker.nextNode() as Text | null) {
    if (t.data.length <= left) {
      left -= t.data.length;
      t.data = '';
    } else {
      t.data = t.data.slice(left);
      left = 0;
    }
  }
  for (let c = p.firstChild; c; c = p.firstChild) {
    const empty = c.nodeType === Node.TEXT_NODE ? !(c as Text).data.trim() : c.nodeName === 'BR' || !(c.textContent ?? '').trim();
    if (!empty) break;
    c.remove();
  }
  if (p.firstChild?.nodeType === Node.TEXT_NODE) (p.firstChild as Text).data = (p.firstChild as Text).data.replace(/^\s+/, '');
}

/**
 * 問題文の中の、文字での図の説明の段落（「［図1−1］…」「［図1 の解説］…」）を開け閉めできる箱にする（はじめは閉じる。
 * 本人の希望・2026-12-06）。見つけ方は src/lib/figAnchor.ts の descHead（過去問セットと同じ）。図を移した（relocateFigures）あとに呼ぶ
 */
export function foldFigureNotes(root: Element) {
  let found = false;
  root.querySelectorAll('[data-dpanel="q"] section.sec').forEach((sec) => {
    if (!/^問題/.test(sec.querySelector('.sec-h')?.textContent ?? '')) return;
    sec.querySelectorAll<HTMLParagraphElement>('.sec-b > p').forEach((p) => {
      const d = descHead(p.textContent ?? '');
      if (!d) return;
      dropHead(p, d.head);
      const box = document.createElement('details');
      box.className = 'rs-figdesc';
      const sum = document.createElement('summary');
      sum.textContent = descSummary(d.name); // 名前の中の数式は、このあとページが MathJax で描く
      p.before(box);
      box.append(sum, p);
      found = true;
    });
  });
  if (found && !document.getElementById('rs-figdesc-css')) {
    const st = document.createElement('style');
    st.id = 'rs-figdesc-css';
    st.textContent = FOLD_CSS;
    document.head.append(st);
  }
}

/** 国語の漢文（```漢文）を訓点つきの縦書きにする関数を、ページの本体に渡す */
export function installKanbun() {
  addKanbunCss();
  (window as unknown as { kanbunHTML: typeof kanbun }).kanbunHTML = kanbun;
}

export function installData(key: CryptoKey) {
  installKanbun();
  const realFetch = window.fetch.bind(window);

  async function load(path: string, cache?: RequestCache): Promise<Response> {
    const res = await realFetch(encPath(path), cache ? { cache } : undefined);
    if (!res.ok) return new Response(null, { status: res.status });
    const body = await decrypt(key, await res.arrayBuffer());
    const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    return new Response(body, { status: 200, headers: { 'content-type': TYPES[ext] ?? 'application/octet-stream' } });
  }

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
    typeof input === 'string' && isDataPath(input) ? load(input, init?.cache) : realFetch(input, init);

  // 図：復号して blob: の URL にする（同じ図は1回だけ取ってくる）
  const urls = new Map<string, Promise<string>>();
  const imageUrl = (p: string) => {
    let u = urls.get(p);
    if (!u) {
      u = load(p).then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return URL.createObjectURL(await r.blob());
      });
      u.catch(() => urls.delete(p));
      urls.set(p, u);
    }
    return u;
  };
  const fill = (root: Element) => {
    root.querySelectorAll<HTMLImageElement>('img[data-rsrc]').forEach((img) => {
      const p = img.getAttribute('data-rsrc') ?? '';
      img.removeAttribute('data-rsrc');
      imageUrl(p).then(
        (u) => {
          img.src = u;
        },
        () => {
          // サイトにまだ入っていない図は、代わりの文（alt）のまま出しておく
          img.classList.add('rs-missing');
        },
      );
    });
  };

  // 図の HTML が入る前に src を外しておき、ありもしない data/img/… を取りに行かないようにする
  const proto = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML') ? Element.prototype : HTMLElement.prototype;
  const d = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
  if (!d?.get || !d.set) return;
  const { get, set } = d;
  Object.defineProperty(proto, 'innerHTML', {
    configurable: true,
    enumerable: d.enumerable,
    get() {
      return get.call(this);
    },
    set(v: string) {
      const s = String(v);
      const q = s.includes('data-dpanel="q"');
      if (!s.includes(' src="data/')) {
        set.call(this, v);
        if (q) {
          relocateFigures(this as Element);
          foldFigureNotes(this as Element);
        }
        return;
      }
      const h = holdImages(s);
      set.call(this, h.html);
      if (h.held) fill(this as Element);
      if (q) {
        relocateFigures(this as Element);
        foldFigureNotes(this as Element);
      }
    },
  });
}

/** ページ本体（<script type="text/x-rashinban">）を動かす */
export function runPage(id = 'rashinban-main') {
  const s = document.createElement('script');
  s.textContent = document.getElementById(id)?.textContent ?? '';
  document.body.append(s);
  enableFigZoom();
}

/**
 * 左上（見出しの上）に「← ホーム」を足す。和文英訳・過去問演習と同じ位置・同じ書き方にそろえる（本人の希望・2026-12-06）。
 * ページ本体の HTML はアーティファクト版のまま。押したときの動きは全ページ共通（src/lib/homeLink.ts）。羅針盤は # で画面を切りかえて履歴が増えるが、
 * 共通の動きは1つ前の履歴がホームのときだけ「戻る」で、そうでなければホームを開く
 */
export function addHomeLink() {
  const top = document.querySelector<HTMLElement>('header.top');
  if (!top || document.querySelector('.rs-home')) return;
  // 両サイト共通の「ホームへ戻る」（枠つきの丸いボタン。形は rashinban/index.html の .home、docs/DESIGN.md）
  const a = document.createElement('a');
  a.className = 'rs-home home';
  a.href = '../';
  a.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>ホームへ戻る';
  top.before(a);
  wireHomeLink(a);
  top.style.paddingTop = '12px'; // ボタンと見出しの間は 12px（ほかのページと同じ）
}

/**
 * 問題・解答の図（img.fig）を押すと、画面いっぱいに出して拡大できるようにする（src/lib/zoom.ts。過去問セットと同じもの。本人の希望・2026-12-12）。
 * ページ本体の HTML はアーティファクト版のままなので、ページ全体で押されたのを拾う。
 */
export function enableFigZoom() {
  if (document.getElementById('rs-zoom-style')) return;
  const st = document.createElement('style');
  st.id = 'rs-zoom-style';
  st.textContent = 'img.fig{cursor:zoom-in}';
  document.head.append(st);
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLImageElement) || !t.matches('img.fig') || !t.currentSrc || t.classList.contains('rs-missing')) return;
    e.preventDefault();
    openZoomFrom(t, 'img.fig:not(.rs-missing)');
  });
}
