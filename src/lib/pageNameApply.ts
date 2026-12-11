import { HOME_LOGIN_KEY, readHomeLogin } from './homeLogin';
import { hrefOfPath, pageName } from './pageName';

/**
 * 別のページ（和文英訳・地理・古文単語330・東大リスニング・受験の羅針盤）の index.html から読む。
 * ホームで付けた名前を、ページの題名（最初の h1）とブラウザのタブの名前に出す（src/lib/pageName.ts）。
 * 各ページの bridge.ts は手でマージするファイルなので、別のファイルにしている（src/lib/pageVersion.ts と同じ）。
 */
function apply() {
  const href = hrefOfPath(location.pathname);
  const h1 = document.querySelector<HTMLElement>('h1');
  if (!href || !h1) return;
  // 元の名前は、はじめに書いてある題名
  const original = h1.dataset.title ?? (h1.textContent ?? '').trim();
  h1.dataset.title = original;
  const name = pageName(readHomeLogin()?.uid, href, original);
  if (h1.textContent !== name) h1.textContent = name;
  if (document.title !== name) document.title = name;
}

apply();
// 戻る操作で残っていた画面が出たとき・ほかのタブ（ホーム）で名前を変えたときも合わせる
window.addEventListener('pageshow', (e) => {
  if (e.persisted) apply();
});
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === HOME_LOGIN_KEY || e.key.startsWith('anki-home-layout:')) apply();
});
export {};
