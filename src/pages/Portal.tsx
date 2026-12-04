import { signOut } from 'firebase/auth';
import { daysUntil, formatDayJa } from '../lib/dates';
import { auth } from '../lib/firebase';

/**
 * 共通ホーム（#/）。同じログイン・同じ利用者の名簿を使うページへの入口。
 * 暗記カード本体（セット一覧・統計・設定）は出さない（#/cards などで開けば今までどおり動く。カードと記録も消していない）。
 * ここではカードのデータを読み込まない（入口を開くたびに Firestore を読まないように）。
 * 見た目は「勉強ホーム デザイン案」の案A（タイルを大きく。本人が選んだ・2026-12-04）。
 */

/** 共通テストの1日目（年度が変わったら書き換える）。この日を過ぎると日数は出さない */
export const KYOTSU_DATE = '2027-01-16';

type Icon = 'cards' | 'exam' | 'compass';
const PAGES: { title: string; desc: string; href: string; icon: Icon; admin?: boolean }[] = [
  { title: '和文英訳 復習カード', desc: '例文暗記（和文英訳）・英熟語・英単語（鉄壁）', href: './wabun/', icon: 'cards' },
  { title: '共通テスト過去問演習', desc: '過去問を問題冊子の画面とマーク欄で解く', href: '../kyotsu-kakomon/', icon: 'exam' },
  // 管理者が自分で使うページなので、入口は管理者にだけ出す（docs/RASHINBAN.md）
  { title: '受験の羅針盤', desc: '過去問の問題・略解・分析をまとめて見る', href: './rashinban/', icon: 'compass', admin: true },
];

function TileIcon({ kind }: { kind: Icon }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (kind === 'cards')
    return (
      <svg {...common}>
        <rect x="3" y="6" width="14" height="14" rx="2" />
        <path d="M7 3h12a2 2 0 0 1 2 2v12" />
      </svg>
    );
  if (kind === 'exam')
    return (
      <svg {...common}>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M9 11h7M9 15h7M9 7h3" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}

export function Portal({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const days = daysUntil(KYOTSU_DATE, Date.now());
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
      <main className="stack portal-home">
        {days >= 0 && (
          <p className="portal-count">
            <span className="portal-pill">
              {days === 0 ? (
                '今日は共通テスト'
              ) : (
                <>
                  共通テストまで <b>{days}</b> 日
                </>
              )}
            </span>
            <span>
              {KYOTSU_DATE.slice(0, 4)}年{formatDayJa(KYOTSU_DATE)}
            </span>
          </p>
        )}
        <div className="portal">
          {PAGES.filter((p) => isAdmin || !p.admin).map((p) => (
            <a key={p.href} className="portal-tile" href={p.href}>
              <span className={'portal-icon ' + p.icon}>
                <TileIcon kind={p.icon} />
              </span>
              <b>{p.title}</b>
              <span className="portal-desc">{p.desc}</span>
              <span className="portal-foot">
                <span className="portal-open">開く →</span>
                {p.admin && <span className="portal-tag">管理者だけ</span>}
              </span>
            </a>
          ))}
        </div>
        <div className="row small muted portal-account">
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
