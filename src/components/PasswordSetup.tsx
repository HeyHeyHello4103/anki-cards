import { GoogleAuthProvider, reauthenticateWithPopup, updatePassword, type User } from 'firebase/auth';
import { useState, type FormEvent } from 'react';
import { auth } from '../lib/firebase';
import { checkNewPassword, linkErrorMessage, MIN_PASSWORD } from '../lib/passwordSetup';

const hasProvider = (u: User, id: string) => u.providerData.some((p) => p.providerId === id);

/**
 * Googleでログインしているアカウントに、メールアドレスとパスワードでのログインを足す。
 * 足したあとは、Googleアカウントを追加できない端末（学校のパソコンなど）でも、
 * ログイン画面の「メールアドレスで」から同じアカウント（同じ記録）に入れる。
 * - where="portal"：勉強ホームの入口。まだパスワードがない人にだけ、たたんだ形で出す
 * - where="settings"：設定のアカウント欄。パスワードを足す・変える
 */
export function PasswordSetup({ where }: { where: 'portal' | 'settings' }) {
  const user = auth.currentUser;
  const [, rerender] = useState(0);
  const [open, setOpen] = useState(where === 'settings');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  if (!user || !user.email) return null;
  const email = user.email;
  const hasPw = hasProvider(user, 'password');
  const hasGoogle = hasProvider(user, 'google.com');
  // 入口では、Googleでログインしていてパスワードがまだない人にだけ出す（設定したあとの案内は残す）
  if (where === 'portal' && (!hasGoogle || (hasPw && !msg))) return null;

  // パスワードがまだないアカウントでも updatePassword でパスワードのログインが足される（uid はそのまま、Googleのログインも残る）。
  // linkWithCredential(EmailAuthProvider…) は同じメールアドレスだと EMAIL_EXISTS になることがある（Auth エミュレーターで確認）ので使わない
  const apply = (u: User) => updatePassword(u, pw);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const bad = checkNewPassword(pw, pw2);
    if (bad) return setMsg({ kind: 'error', text: bad });
    setBusy(true);
    setMsg(null);
    const added = !hasPw;
    try {
      try {
        await apply(user);
      } catch (err) {
        const code = (err as { code?: string }).code ?? '';
        if (code !== 'auth/requires-recent-login') throw err;
        // しばらく前にログインした場合は、Googleでもう一度確かめてから続ける
        if (!hasGoogle) {
          setMsg({ kind: 'error', text: '安全のため、いったんログアウトしてログインし直してから、もう一度設定してください' });
          return;
        }
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
        await apply(user);
      }
      await user.reload().catch(() => {});
      setPw('');
      setPw2('');
      setMsg({
        kind: 'ok',
        text: added
          ? `設定しました。Googleアカウントを追加できない端末（学校のパソコンなど）では、ログイン画面の「メールアドレスで」→「ログイン」から、${email} とこのパスワードで入れます（勉強ホーム・共通テスト過去問演習のどちらも同じです）。「はじめて使う」は押さないでください。`
          : 'パスワードを変えました。',
      });
      rerender((n) => n + 1);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setMsg({ kind: 'error', text: linkErrorMessage(code) ?? '安全のため、いったんログアウトしてログインし直してから、もう一度設定してください' });
    } finally {
      setBusy(false);
    }
  };

  const title = hasPw ? 'パスワードを変える' : 'Googleなしでもログインできるようにする';

  return (
    <div className={'stack pw-setup' + (where === 'portal' ? ' portal-pw small' : '')}>
      {where === 'portal' && !open ? (
        <button type="button" className="link-btn" onClick={() => setOpen(true)}>
          学校のパソコンなど、Googleでログインできない端末でも使う
        </button>
      ) : (
        <>
          {where === 'settings' && <div className="small muted">{title}</div>}
          {!hasPw && (
            <p className="small muted" style={{ margin: 0 }}>
              このアカウント（{email}）にパスワードを付けると、Googleアカウントを追加できない端末でも、メールアドレスとパスワードで同じアカウントに入れます。記録はそのまま使えます。共用のパソコンでは、使い終わったら必ずログアウトしてください。
            </p>
          )}
          {!(msg?.kind === 'ok' && !hasPw) && (
            <form className="stack" onSubmit={submit}>
              <input type="email" autoComplete="username" value={email} readOnly hidden />
              <label className="field">
                新しいパスワード（{MIN_PASSWORD}文字以上）
                <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
              </label>
              <label className="field">
                確認のためもう一度
                <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
              </label>
              <div className="row">
                <button className="btn primary" type="submit" disabled={busy}>
                  {hasPw ? 'パスワードを変える' : 'パスワードを付ける'}
                </button>
                {where === 'portal' && (
                  <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>
                    閉じる
                  </button>
                )}
              </div>
            </form>
          )}
        </>
      )}
      {msg && <div className={'notice ' + msg.kind}>{msg.text}</div>}
    </div>
  );
}
