import type { ReactNode } from 'react';
import { useAuthState, emailOf } from './lib/auth';
import { configured } from './lib/firebase';
import { useRoute } from './lib/router';
import { useUpdateAvailable } from './lib/version';
import { sectionsOf, type Scope } from './lib/session';
import { DataProvider, useData } from './lib/store';
import { Admin } from './pages/Admin';
import { Home } from './pages/Home';
import { Login, NotMember, VerifyEmail } from './pages/Login';
import { Portal } from './pages/Portal';
import { SetList } from './pages/SetList';
import { SetStart } from './pages/SetStart';
import { ProgressExport, Settings } from './pages/Settings';
import { Stats } from './pages/Stats';
import { Study } from './pages/Study';

/**
 * #/study/u/{科目}/{セット}/go/{区分}  … 学習（区分は all か、区分の番号をカンマ区切り）
 * #/study/weak/{科目}/{セット}          … 苦手カードの復習
 */
function scopeFrom(route: string[], sectionsFor: (subject: string, unit: string) => string[]): Scope | null {
  const [, kind, subject, unit, goWord, sel] = route;
  if (!subject || !unit) return null;
  if (kind === 'weak') return { kind: 'weak', subject, unit };
  if (kind !== 'u' || goWord !== 'go') return null;
  if (!sel || sel === 'all') return { kind: 'unit', subject, unit };
  const all = sectionsFor(subject, unit);
  const sections = sel
    .split(',')
    .map((i) => all[Number(i)])
    .filter((x): x is string => x !== undefined);
  return { kind: 'unit', subject, unit, sections: sections.length ? sections : undefined };
}

function Shell() {
  const d = useData();
  const route = useRoute();
  const page = route[0] ?? '';

  if (d.loadError) {
    return (
      <div className="app">
        <div className="auth-box notice error">データを読み込めませんでした: {d.loadError}</div>
      </div>
    );
  }
  if (!d.ready) return <div className="spinner" aria-label="読み込み中" />;

  const scope =
    page === 'study'
      ? scopeFrom(route, (subject, unit) => sectionsOf(d.cards.filter((c) => c.s === subject && c.u === unit)))
      : null;
  if (scope) {
    return (
      <div className="app">
        <div style={{ height: 'calc(12px + env(safe-area-inset-top))' }} />
        {/* key を変えて、範囲が変わったら学習を最初から組み立て直す */}
        <Study key={route.join('/')} scope={scope} />
      </div>
    );
  }

  // 暗記カード本体（セット一覧 #/cards・統計・設定）はメニューに出さない。URL で開けば今までどおり使える
  const links: [string, string, string][] = [['', 'ホーム', '#/']];
  if (d.isAdmin) links.push(['admin', '管理', '#/admin']);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          勉強ホーム
        </a>
        <nav className="nav">
          {links.map(([key, label, href]) => (
            <a key={key} href={href} aria-current={page === key ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </header>
      <main>
        {page === 'study' && route[1] === 'u' && route[2] && route[3] ? (
          <SetStart key={route[2] + '/' + route[3]} subject={route[2]} unit={route[3]} />
        ) : page === 'list' && route[1] && route[2] ? (
          <SetList key={route[1] + '/' + route[2]} subject={route[1]} unit={route[2]} />
        ) : page === 'stats' ? (
          <Stats />
        ) : page === 'settings' ? (
          <Settings />
        ) : page === 'export' ? (
          // #/export/{セット名}/{区分名} … 学習記録の書き出しを、セットと区分を選んだ状態で開く
          <ProgressExport key={route.join('/')} preset={route[1] ? { set: route[1], section: route[2] } : undefined} />
        ) : page === 'admin' ? (
          <Admin tab={route[1] ?? 'cards'} />
        ) : (
          <Home />
        )}
      </main>
    </div>
  );
}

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
          <DataProvider key={state.user.uid} uid={state.user.uid} email={email} displayName={name} member={state.member}>
            <Shell />
          </DataProvider>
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
