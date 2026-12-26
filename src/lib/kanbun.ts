/**
 * 国語の文字版の書き方（羅針盤のページと過去問セットで共通）。
 *
 * - ふりがな：｜親文字《ふりがな》。傍点は ｜親文字《・・》
 * - 漢文：```漢文 〜 ``` で囲んだ中は、訓点つきの縦書きにする。1行が1行。
 *   漢字のあとに 《ふりがな》・カタカナ（送り仮名）・[返り点] の順（古文・漢文 復習カードの漢文の書き方に合わせた）。
 *   傍線は <a>…</a>（a〜e。右に線と記号）。全角の空白はそのままあける。
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** エスケープした後の文の ｜漢字《かな》 を ruby にする。表の区切りの「 ｜ 」は、すぐ後ろに《 》がないのでそのまま */
export const ruby = (html: string) => html.replace(/｜([^｜《》\n<]{1,20})《([^《》\n<]{1,24})》/g, '<ruby>$1<rt>$2</rt></ruby>');

const TOKEN = /<(\/?)([a-z])>|(　)|([^\s《》[\]<>ァ-ヶー])(?:《([^》]*)》)?([ァ-ヶー]*)(?:\[([^\]]+)\])?/gu;

function line(src: string): string {
  let out = '';
  for (const m of src.matchAll(TOKEN)) {
    if (m[2]) out += m[1] ? '</span>' : `<span class="kb-u"><span class="kb-l">${m[2]}</span>`;
    else if (m[3]) out += '<span class="kb-sp"></span>';
    else {
      const right = (m[5] ?? '') + (m[6] ?? '');
      // 右のかなは半分の大きさ。長いときは字の送りを広げて、次の字のかなと重ならないようにする
      const h = Math.max(1.9, right.length * 0.5 + 0.1);
      out +=
        `<span class="kb-c" style="height:${h}em">${esc(m[4])}` +
        (right ? `<span class="kb-r">${esc(right)}</span>` : '') +
        (m[7] ? `<span class="kb-k">${esc(m[7])}</span>` : '') +
        '</span>';
    }
  }
  return `<div class="kb-line">${out}</div>`;
}

export const kanbun = (src: string) => `<div class="kanbun" tabindex="0">${src.split('\n').filter((l) => l.trim()).map(line).join('')}</div>`;

export const KANBUN_CSS = `
.kanbun{writing-mode:vertical-rl;overflow-x:auto;max-width:100%;padding:22px 2px 12px;margin:12px 0;font-size:19px;line-height:1}
.kanbun .kb-line{white-space:nowrap;margin-right:1.55em}
.kanbun .kb-c{display:inline-block;position:relative;width:1em;vertical-align:top}
.kanbun .kb-r,.kanbun .kb-k{position:absolute;font-size:.5em;line-height:1;white-space:nowrap}
.kanbun .kb-r{left:2.1em;top:0}
.kanbun .kb-k{left:0;top:2.15em}
.kanbun .kb-sp{display:inline-block;width:1em;height:.8em}
.kanbun .kb-u{display:inline-block;position:relative}
.kanbun .kb-u::after{content:"";position:absolute;left:1.68em;top:0;bottom:.5em;border-left:1.5px solid currentColor}
.kanbun .kb-l{position:absolute;writing-mode:horizontal-tb;font-size:12px;line-height:1;left:29px;top:-14px}
.sec-b rt{font-size:.5em}`;

/** ページに1回だけ CSS を足す */
export function addKanbunCss() {
  if (document.getElementById('kanbun-css')) return;
  const st = document.createElement('style');
  st.id = 'kanbun-css';
  st.textContent = KANBUN_CSS;
  document.head.append(st);
}
