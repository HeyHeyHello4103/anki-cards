import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';

/**
 * 共通ホーム（#/）。同じログイン・同じ利用者の名簿を使うページへの入口。
 * 暗記カード本体（セット一覧・統計・設定）は出さない（#/cards などで開けば今までどおり動く。カードと記録も消していない）。
 * ここではカードのデータを読み込まない（入口を開くたびに Firestore を読まないように）。
 */
const PAGES: { title: string; desc: string; href: string; admin?: boolean }[] = [
  { title: '和文英訳 復習カード', desc: '例文暗記（和文英訳）・英熟語・英単語（鉄壁）', href: './wabun/' },
  { title: '共通テスト過去問演習', desc: '過去問を問題冊子の画面とマーク欄で解く', href: '../kyotsu-kakomon/' },
  // 管理者が自分で使うページなので、入口は管理者にだけ出す（docs/RASHINBAN.md）
  { title: '受験の羅針盤', desc: '過去問の問題・略解・分析をまとめて見る', href: './rashinban/', admin: true },
];

export function Portal({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          勉強ホーム
        </a>
        <nav className="nav">
          {isAdmin && <a href="#/admin/members">管理</a>}
        </nav>
      </header>
      <main className="stack">
        <div className="portal">
          {PAGES.filter((p) => isAdmin || !p.admin).map((p) => (
            <a key={p.href} className="panel portal-tile" href={p.href}>
              <b>{p.title}</b>
              <span>{p.desc}</span>
            </a>
          ))}
        </div>
        <div className="row small muted">
          <span>{name} でログイン中</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => signOut(auth)}>
            ログアウト
          </button>
        </div>
      </main>
    </div>
  );
}
