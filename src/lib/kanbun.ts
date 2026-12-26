/**
 * 国語の文字版の書き方（羅針盤のページと過去問セットで共通）。
 *
 * - ふりがな：｜親文字《ふりがな》。傍点は ｜親文字《・・》
 * - 漢文：```漢文 〜 ``` で囲んだ中は、訓点つきの縦書きにする。1行が1行。
 *   漢字のあとに 《ふりがな》・カタカナ（送り仮名）・{左の送り仮名}・[返り点]・句読点 の順（古文・漢文 復習カードの漢文の書き方に合わせた）。
 *   { } は再読文字の2度目の読み（猶ホ{キ}[二]）。熟語をつなぐ線は返り点の後ろに ‐（窮[二‐]歴）。返り点がなく線だけのときは 惟[‐]只。
 *   長い行は枠の高さで折り返すので、散文は1段落を1行に書く。
 *   空欄は □《b》（四角の中に記号）。
 *   傍線は <a>…</a>（a〜e。右に線と記号）。全角の空白はそのままあける。
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** エスケープした後の文の ｜漢字《かな》 を ruby にする。表の区切りの「 ｜ 」は、すぐ後ろに《 》がないのでそのまま */
export const ruby = (html: string) => html.replace(/｜([^｜《》\n<]{1,20})《([^《》\n<]{1,24})》/g, '<ruby>$1<rt>$2</rt></ruby>');

const TOKEN = /<(\/?)([a-z])>|(　|[「『・]|[」』][、。]?)|([^\s《》[\]{}<>ァ-ヶー、。])(?:《([^》]*)》)?([ァ-ヶー]*)(?:\{([^}]*)\})?(?:\[([^\]‐]*)(‐)?\])?([、。])?/gu;

function line(src: string): string {
  let out = '';
  let mark = ''; // 傍線の記号は最初の字に付ける（傍線が列をまたいでも、記号の位置がずれない）
  for (const m of src.matchAll(TOKEN)) {
    if (m[2]) {
      out += m[1] ? '</span>' : '<span class="kb-u">';
      mark = m[1] ? '' : `<span class="kb-l">${m[2]}</span>`;
    }
    else if (m[3]) out += m[3] === '　' ? '<span class="kb-sp"></span>' : `<span class="kb-b">${m[3][0]}${m[3][1] ? `<span class="kb-p">${m[3][1]}</span>` : ''}</span>`;
    else {
      // 空欄は □《b》。四角の中に記号を入れる
      if (m[4] === '□' && m[5]) {
        out += `<span class="kb-box">${esc(m[5])}</span>`;
        continue;
      }
      const right = (m[5] ?? '') + (m[6] ?? '');
      // 右のかなは半分の大きさ。長いときは字の送りを広げて、次の字のかなと重ならないようにする
      const h = Math.max(m[10] ? 2.3 : 1.9, right.length * 0.5 + 0.1);
      out +=
        `<span class="kb-c" style="height:${h}em">${esc(m[4])}` +
        (right ? `<span class="kb-r">${esc(right)}</span>` : '') +
        (m[7] ? `<span class="kb-m">${esc(m[7])}</span>` : '') +
        (m[8] || m[9] ? `<span class="kb-k${m[9] ? (m[8] ? ' kb-h' : ' kb-n') : ''}${m[8].length > 1 ? ' kb-2' : ''}">${esc(m[8])}</span>` : '') +
        (m[10] ? `<span class="kb-p">${m[10]}</span>` : '') +
        mark +
        '</span>';
      mark = '';
    }
  }
  return `<div class="kb-line">${out}</div>`;
}

export const kanbun = (src: string) => `<div class="kanbun" tabindex="0">${src.split('\n').filter((l) => l.trim()).map(line).join('')}</div>`;

export const KANBUN_CSS = `
.kanbun{writing-mode:vertical-rl;overflow-x:auto;max-width:100%;max-height:640px;padding:22px 2px 12px 10px;margin:12px 0;font-size:19px;line-height:1}
.kanbun .kb-line{line-height:2.55em}
.kanbun .kb-c{display:inline-block;position:relative;width:1em;line-height:1;vertical-align:middle}
.kanbun .kb-r,.kanbun .kb-k,.kanbun .kb-m{position:absolute;font-size:.5em;line-height:1;white-space:nowrap}
.kanbun .kb-r{left:2.1em;top:0}
.kanbun .kb-k{left:0;top:2.15em}
.kanbun .kb-m{left:-1.1em;top:2em}
.kanbun .kb-h{border-right:1.5px solid currentColor}
.kanbun .kb-n{left:1em;top:2.2em;height:1.5em;border-left:1.5px solid currentColor}
.kanbun .kb-2{letter-spacing:-.42em;margin-top:-.15em}
.kanbun .kb-p{position:absolute;left:0;top:1em}
.kanbun .kb-sp{display:inline-block;position:relative;width:1em;height:.8em;line-height:1;vertical-align:middle}
.kanbun .kb-b{display:inline-block;position:relative;width:1em;height:1em;line-height:1;vertical-align:middle}
.kanbun .kb-b:has(.kb-p){height:1.6em}
.kanbun .kb-b .kb-p{top:.5em}
.kanbun .kb-box{display:inline-block;position:relative;width:1.2em;height:1.2em;margin-bottom:.5em;border:1.5px solid currentColor;box-sizing:border-box;writing-mode:horizontal-tb;text-align:center;line-height:1em;font-size:1em;vertical-align:middle}
.kanbun .kb-u>*::after{content:"";position:absolute;left:1.68em;top:0;bottom:0;border-left:1.5px solid currentColor}
.kanbun .kb-u>:last-child::after{bottom:.5em}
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
