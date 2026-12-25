import { lazy, Suspense, useEffect } from 'react';
import { useAuthState, emailOf } from './lib/auth';
import { configured } from './lib/firebase';
import { useRoute } from './lib/router';
import { readHomeLogin, writeHomeLogin } from './lib/homeLogin';
import { markSeen } from './lib/seen';
import { pageName } from './lib/pageName';
import { useUpdateAvailable } from './lib/version';
import { Login, NotMember, VerifyEmail } from './pages/Login';
import { Portal } from './pages/Portal';
import { SPECTATE, stopSpectate } from './lib/spectate';
import type { MemberDoc } from './lib/types';

/** 管理（#/admin）。カードのデータは読まない（2026-12-22。src/pages/AdminApp.tsx） */
const AdminApp = lazy(() => import('./pages/AdminApp'));
/** 過去問セット（#/sets。docs/KAKOSET.md）。カードのデータは読まない */
const SetsApp = lazy(() => import('./kakoset/SetsApp'));
/** まちがいカード（#/machigai。docs/MACHIGAI.md） */
const MachigaiApp = lazy(() => import('./machigai/MachigaiApp'));

function SetupNeeded() {
  return (
    <div className="app">
      <div className="auth-box panel stack">
        <h1>準備中です</h1>
        <p style={{ margin: 0 }}>
          Firebase の設定がまだ入っていません。<code>src/firebaseConfig.ts</code> に Firebase コンソールの値を入れてください。
        </p>
      </div>
    </div>
  );
}

/** 新しい版が公開されていたら知らせる */
function UpdateBanner() {
  const available = useUpdateAvailable();
  if (!available) return null;
  return (
    <div className="update-banner" role="status">
      <span>新しいバージョンがあります</span>
      <button className="btn small primary" onClick={() => location.reload()}>
        更新する
      </button>
    </div>
  );
}

export function App() {
  if (!configured) return <SetupNeeded />;
  return (
    <>
      <UpdateBanner />
      <AuthGate />
    </>
  );
}

/** ブラウザのタブの名前とアイコン。ほかのページ（和文英訳など）と同じく、開いているページの名前を出す。
 *  ホームで入口の名前を変えていれば、その名前を出す（href は勉強ホームの入口と同じ。src/lib/pageName.ts）。
 *  まちがいカードはカード系のページと同じアイコン（docs/DESIGN.md） */
const PAGE_HEAD: Record<string, { title: string; href: string; icon?: string; touch?: string }> = {
  sets: { title: '過去問セット', href: '#/sets' },
  machigai: { title: 'まちがいカード', href: '#/machigai', icon: './cards-icon.svg', touch: './cards-apple-touch-icon.png' },
};
function usePageHead(page: string, uid: string) {
  useEffect(() => {
    const head = PAGE_HEAD[page];
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const touch = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    // はじめの値（index.html のもの）を覚えておき、ほかの画面に戻ったら元に戻す
    if (icon && !icon.dataset.base) icon.dataset.base = icon.getAttribute('href') || '';
    if (touch && !touch.dataset.base) touch.dataset.base = touch.getAttribute('href') || '';
    document.title = head ? pageName(uid || readHomeLogin()?.uid, head.href, head.title) : '勉強ホーム';
    if (icon) icon.setAttribute('href', head?.icon ?? icon.dataset.base ?? '');
    if (touch) touch.setAttribute('href', head?.touch ?? touch.dataset.base ?? '');
  }, [page, uid]);
}

function AuthGate() {
  const [state, recheck] = useAuthState();
  const route = useRoute();
  /* 見るだけモード（src/lib/spectate.ts）。始めた管理者がログインしているときだけ、その人の画面として出す。
     ログアウトした・別の人だった・管理者でなくなったときは、やめて開き直す（確かめている途中と、電波がなくて確かめられなかったときはそのまま） */
  const spec = SPECTATE;
  const specOk = !!spec && state.status === 'ready' && state.member.role === 'admin' && state.user.uid === spec.by;
  const specBad = !!spec && state.status !== 'loading' && state.status !== 'error' && !specOk;
  useEffect(() => {
    if (!specBad) return;
    stopSpectate();
    location.reload();
  }, [specBad]);
  /* 利用登録まで確かめたら、勉強ホームのログインとしてこの端末に覚えておく（src/lib/homeLogin.ts）。
     ログアウトした・利用登録が外れたときは消す。確かめている途中と、電波がなくて確かめられなかったときはそのまま */
  const ready = state.status === 'ready' ? state : null;
  const readyUid = ready ? ready.user.uid : '';
  const readyEmail = ready ? emailOf(ready.user) : '';
  const readyName = ready ? ready.member.name || ready.user.displayName || readyEmail.split('@')[0] : '';
  const readyAdmin = ready ? ready.member.role === 'admin' : false;
  usePageHead(route[0] ?? '', spec ? spec.uid : readyUid);
  useEffect(() => {
    if (spec) return; // 見るだけモードでは、この端末のログインの控えを書き換えない
    if (state.status === 'ready') writeHomeLogin({ uid: readyUid, email: readyEmail, name: readyName, isAdmin: readyAdmin });
    else if (state.status !== 'loading' && state.status !== 'error') writeHomeLogin(null);
  }, [spec, state.status, readyUid, readyEmail, readyName, readyAdmin]);
  /* ログインした日の印（src/lib/seen.ts）。開いたままの日をまたいでも、画面に戻ったときにもう一度見る */
  useEffect(() => {
    if (!readyUid || spec) return; // 見るだけモードでは付けない（管理者が見ただけで、ログインした日にしない）
    const who = { email: readyEmail, name: readyName };
    markSeen(readyUid, who);
    const onShow = () => document.visibilityState === 'visible' && markSeen(readyUid, who);
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [spec, readyUid, readyEmail, readyName]);
  if (specBad) return <div className="spinner" aria-label="読み込み中" />;
  switch (state.status) {
    case 'loading': {
      /* ホーム（#/）はリンクが並ぶだけなので、前回ホームで確かめたログインがあれば確認を待たずにその中身で出す。
         確認が終わったら結果どおりに出し直す（ログアウトされていればログイン画面） */
      const home = (route[0] ?? '') === '' && !spec ? readHomeLogin() : null;
      if (home) return <Portal uid={home.uid} name={home.name} isAdmin={home.isAdmin} />;
      /* 管理（#/admin）も、前回ホームで管理者だと確かめていれば確認を待たずに出す（2026-12-25。見るだけモードの「やめる」は開き直して学習状況に戻るため）。
         ready のときと同じ <Ready> で出すので、確認が終わっても作り直さない（学習状況の読み込みが2回にならない）。読めるものはルールで守られている */
      const admin = route[0] === 'admin' && !spec ? readHomeLogin() : null;
      if (admin?.isAdmin) return <Ready uid={admin.uid} name={admin.name} email={admin.email} member={{ role: 'admin', name: admin.name }} />;
      return <div className="spinner" aria-label="読み込み中" />;
    }
    case 'signedOut':
      return (
        <div className="app">
          <Login />
        </div>
      );
    case 'unverified':
      return (
        <div className="app">
          <VerifyEmail user={state.user} onRecheck={recheck} />
        </div>
      );
    case 'notMember':
      return (
        <div className="app">
          <NotMember user={state.user} onRecheck={recheck} />
        </div>
      );
    case 'error':
      return (
        <div className="app">
          <div className="auth-box notice error">ログイン状態を確認できませんでした：{state.message}</div>
        </div>
      );
    case 'ready': {
      if (spec && specOk) {
        // 見る人の画面。管理の入口は出さない（その人の画面と同じにする）。書き込みは src/lib/firestoreGuard.ts が止める
        const member: MemberDoc = { role: 'member', name: spec.name };
        return <Ready uid={spec.uid} name={spec.name} email={spec.email} member={member} />;
      }
      const email = emailOf(state.user);
      const name = state.member.name || state.user.displayName || email.split('@')[0];
      return <Ready uid={state.user.uid} name={name} email={email} member={state.member} />;
    }
  }
}

/** 前の暗記カード本体の画面（#/study・#/stats・#/settings など）を開いたときは、ホームに移す。
 *  その画面はホームから行けなくなっていたので、2026-12-25 に消した（コードの点検の10）。旧カードの記録は消していない（管理の「旧暗記カード」で見られる） */
function GoHome({ uid, name, isAdmin }: { uid: string; name: string; isAdmin: boolean }) {
  useEffect(() => {
    history.replaceState(null, '', location.pathname + location.search + '#/');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }, []);
  return <Portal uid={uid} name={name} isAdmin={isAdmin} sync />;
}

/** ホーム（#/）は共通ホームの入口だけを出し、カードのデータは読み込まない。過去問セット（#/sets）・まちがいカード・管理は開いたときに読み込む。
 *  見るだけモードでは member が利用者なので、管理は「管理者だけ」と出る */
function Ready({ uid, name, email, member }: { uid: string; name: string; email: string; member: MemberDoc }) {
  const route = useRoute();
  const isAdmin = member.role === 'admin';
  if ((route[0] ?? '') === '') return <Portal uid={uid} name={name} isAdmin={isAdmin} sync />;
  if (route[0] === 'admin')
    return (
      <Suspense fallback={<div className="spinner" aria-label="読み込み中" />}>
        <AdminApp tab={route[1] ?? ''} me={{ uid, email, name, member }} />
      </Suspense>
    );
  if (route[0] === 'sets')
    return (
      <Suspense fallback={<div className="spinner" aria-label="読み込み中" />}>
        <SetsApp uid={uid} isAdmin={isAdmin} />
      </Suspense>
    );
  if (route[0] === 'machigai')
    return (
      <Suspense fallback={<div className="spinner" aria-label="読み込み中" />}>
        <MachigaiApp uid={uid} />
      </Suspense>
    );
  return <GoHome uid={uid} name={name} isAdmin={isAdmin} />;
}
