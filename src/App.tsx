import { lazy, Suspense, type ReactNode } from 'react';
import { useAuthState, emailOf } from './lib/auth';
import { configured } from './lib/firebase';
import { useRoute } from './lib/router';
import { useUpdateAvailable } from './lib/version';
import { Login, NotMember, VerifyEmail } from './pages/Login';
import { Portal } from './pages/Portal';

/** 管理と暗記カード本体（カードのデータ・KaTeX を使う重い部分）は、開いたときに読み込む */
const MainApp = lazy(() => import('./CardApp'));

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

function AuthGate() {
  const [state, recheck] = useAuthState();
  switch (state.status) {
    case 'loading':
      return <div className="spinner" aria-label="読み込み中" />;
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
          <div className="auth-box notice error">ログイン状態を確認できませんでした: {state.message}</div>
        </div>
      );
    case 'ready': {
      const email = emailOf(state.user);
      const name = state.member.name || state.user.displayName || email.split('@')[0];
      return (
        <Ready name={name} isAdmin={state.member.role === 'admin'}>
          <Suspense fallback={<div className="spinner" aria-label="読み込み中" />}>
            <MainApp uid={state.user.uid} email={email} displayName={name} member={state.member} />
          </Suspense>
        </Ready>
      );
    }
  }
}

/** ホーム（#/）は共通ホームの入口だけを出し、カードのデータは読み込まない。ほかの画面（管理など）は今までどおり */
function Ready({ name, isAdmin, children }: { name: string; isAdmin: boolean; children: ReactNode }) {
  const route = useRoute();
  if ((route[0] ?? '') === '') return <Portal name={name} isAdmin={isAdmin} />;
  return <>{children}</>;
}
