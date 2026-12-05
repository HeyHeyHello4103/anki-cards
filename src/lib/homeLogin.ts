/**
 * 勉強ホームで確かめたログイン（この端末の localStorage に保存）。
 *
 * Firebase のログインの確認は、ページを開くたびにネットワークで利用者を確かめてから終わる（スマホでは数秒かかることがある）。
 * 勉強ホームで一度確かめたら、ほかのページ（ホームのトップ・和文英訳・羅針盤・共通テスト過去問演習。どれも同じオリジン）は
 * これを見て確認を待たずに開き、確認は後ろで続ける（本人の希望・2026-12-05「勉強ホームで一度認証したら一切の認証なしで進むように」）。
 * 確認の結果が違えば（ログアウトされていた・別の人だった）これを消して開き直す。次からは今までどおり確認を待つ。
 *
 * - 書くのは勉強ホームだけ（利用登録まで確かめたとき）。ログアウト・利用登録が外れたときは消す。消すのはどのページでもよい。
 * - キーの名前と中身の形は共通テスト過去問演習（kyotsu-kakomon の src/main.js）も読むので変えない。
 * - データの守りは Firestore のルールと暗号化なので、ここで待たなくても読めるものは変わらない（読めるのはこの端末に前からあるものだけ）。
 */
export const HOME_LOGIN_KEY = 'anki-home';

export type HomeLogin = { uid: string; email: string; name: string; isAdmin: boolean };

/** 保存した中身を確かめて返す。形が違えば null */
export function parseHomeLogin(raw: string | null): HomeLogin | null {
  try {
    const v = JSON.parse(raw || 'null') as Partial<HomeLogin> | null;
    if (!v || typeof v.uid !== 'string' || !v.uid || typeof v.email !== 'string' || typeof v.name !== 'string') return null;
    return { uid: v.uid, email: v.email, name: v.name, isAdmin: v.isAdmin === true };
  } catch {
    return null;
  }
}

export function readHomeLogin(): HomeLogin | null {
  try {
    return parseHomeLogin(localStorage.getItem(HOME_LOGIN_KEY));
  } catch {
    return null;
  }
}

export function writeHomeLogin(v: HomeLogin | null) {
  try {
    if (v) localStorage.setItem(HOME_LOGIN_KEY, JSON.stringify(v));
    else localStorage.removeItem(HOME_LOGIN_KEY);
  } catch {
    // 保存できなくても、毎回確認を待つだけ
  }
}
