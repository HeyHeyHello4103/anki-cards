import { nameOf, readLocalLayout } from './homeLayoutLocal';

/**
 * 勉強ホームで入口の名前を変えたら、開いたページの名前（題名とブラウザのタブ）も同じにする（本人の希望・2026-12-11
 * 「カードの表示の名前変えても開けたあとはまだ和文英訳復習カードのままになってる。共通にさせることできん？」）。
 * 名前はホームが保存したこの端末の写し（src/lib/homeLayout.ts の readLocalLayout）から読む。ここでは Firestore を読まない。
 * ホームを開くとアカウントの名前と合わせるので、ほかの端末で変えた名前も、ホームから開けばそろう。
 */

/** 入口の href（勉強ホームの PAGES と同じ書き方）に付けた名前。変えていなければ・ログインが分からなければ original */
export function pageName(uid: string | null | undefined, href: string, original: string): string {
  if (!uid) return original;
  return nameOf(readLocalLayout(uid), { href, title: original });
}

/** 別のページ（wabun/ など）の入口の href。パスの最後のフォルダから作る（/anki-cards/wabun/ → ./wabun/） */
export function hrefOfPath(pathname: string): string | null {
  const m = /\/([^/]+)\/(?:index\.html)?$/.exec(pathname);
  return m ? `./${m[1]}/` : null;
}
