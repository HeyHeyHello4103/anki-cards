/**
 * Googleでログインしているアカウントに、メールアドレスとパスワードでのログインを足す（パスワードを変える）ときの決まり。
 * 学校のパソコンなど、Googleアカウントを追加できない端末から同じアカウントに入るため。
 * 勉強ホームと共通テスト過去問演習は同じ Firebase のプロジェクトなので、ここで決めたパスワードは両方で使える。
 */

export const MIN_PASSWORD = 8;

/** 入力のチェック。問題がなければ null */
export function checkNewPassword(pw: string, pw2: string): string | null {
  if (pw.length < MIN_PASSWORD) return `パスワードは${MIN_PASSWORD}文字以上にしてください`;
  if (pw !== pw2) return '確認のパスワードが一致しません';
  return null;
}

/** パスワードを足す・変えるときに Firebase が返すエラーの説明。null は「ログインし直してから続ける」 */
export function linkErrorMessage(code: string): string | null {
  switch (code) {
    case 'auth/requires-recent-login':
      return null;
    case 'auth/weak-password':
      return `パスワードは${MIN_PASSWORD}文字以上にしてください`;
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return 'このメールアドレスでは、パスワードのアカウントが別にあります。ログイン画面の「パスワードを忘れた場合」を使ってください';
    case 'auth/popup-blocked':
      return 'ポップアップがブロックされました。ブラウザの設定でこのサイトのポップアップを許可してください';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Googleでの確認が途中で閉じられました。もう一度押してください';
    case 'auth/user-mismatch':
      return 'いまログインしているのとは別のGoogleアカウントが選ばれました。同じアカウントを選んでください';
    case 'auth/network-request-failed':
      return 'インターネットに接続できません';
    case 'auth/too-many-requests':
      return '試行回数が多すぎます。しばらく待ってからもう一度お試しください';
    case 'auth/operation-not-allowed':
      return 'メールアドレスとパスワードでのログインが有効になっていません（管理者の方へ：Authentication →「ログイン方法」で有効にしてください）';
    default:
      return `設定できませんでした（${code || '不明なエラー'}）`;
  }
}
