import { signOut } from 'firebase/auth';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { daysUntil, formatDayJa } from '../lib/dates';
import { auth } from '../lib/firebase';

/**
 * 共通ホーム（#/）。同じログイン・同じ利用者の名簿を使うページへの入口。
 * 暗記カード本体（セット一覧・統計・設定）は出さない（#/cards などで開けば今までどおり動く。カードと記録も消していない）。
 * ここではカードのデータを読み込まない（入口を開くたびに Firestore を読まないように）。
 * 見た目は「勉強ホーム デザイン案」の案A（タイルを大きく。本人が選んだ・2026-12-04）。
 * タイルの説明文は出さない（本人の希望・2026-12-05）。
 * 入口は内容ごと（問題演習・暗記カード・解説・資料）に見出しを付けて分ける（本人の希望・2026-12-06）。
 * 暗記カードは縦に並べず、横にスライドして見る（本人の希望・2026-12-06。SLIDE_GROUPS）。
 */

/** 共通テストの1日目（年度が変わったら書き換える）。この日を過ぎると日数は出さない */
export const KYOTSU_DATE = '2027-01-16';

type Icon = 'cards' | 'exam' | 'compass' | 'sets';

/** 入口を内容で分ける（本人の希望・2026-12-06「問題演習、暗記カードみたいな感じで」）。この順に並べる */
export const GROUPS = ['問題演習', '暗記カード', '解説・資料'] as const;
export type Group = (typeof GROUPS)[number];

/** 横にスライドして見る分け方（本人の希望・2026-12-06「暗記カードのやつ、縦に繋げずに横にスライド式に」）。
 *  次の入口が少しのぞくので、続きがあることが分かる。マウスで使う端末では見出しの右に ‹ › も出す */
export const SLIDE_GROUPS: ReadonlySet<Group> = new Set<Group>(['暗記カード']);

export type PortalPage = { title: string; href: string; icon: Icon; group: Group; admin?: boolean };
export const PAGES: PortalPage[] = [
  { title: '共通テスト過去問演習', href: '../kyotsu-kakomon/', icon: 'exam', group: '問題演習' },
  // 羅針盤の問題から自分で作る演習セット（docs/KAKOSET.md）。利用者みんなに出す
  { title: '過去問セット', href: '#/sets', icon: 'sets', group: '問題演習' },
  // 暗記カードの並びは 和文英訳 → 古文単語330 → 地理（本人の希望・2026-12-06）
  { title: '和文英訳 復習カード', href: './wabun/', icon: 'cards', group: '暗記カード' },
  // 単語・例文・付録（docs/KOBUN330.md）。利用者みんなに出す（本人の希望・2026-12-06）
  { title: '古文単語330 復習カード', href: './kobun330/', icon: 'cards', group: '暗記カード' },
  // 地理プリント一問一答・生産品の特徴・国の特徴・統計の指標（docs/CHIRI.md）
  { title: '地理 一問一答カード', href: './chiri/', icon: 'cards', group: '暗記カード' },
  // 管理者が自分で使うページなので、入口は管理者にだけ出す（docs/RASHINBAN.md）
  { title: '受験の羅針盤', href: './rashinban/', icon: 'compass', group: '解説・資料', admin: true },
];

/** 見せる入口を内容ごとにまとめる。入口が1つもない分け方は出さない */
export function portalGroups(isAdmin: boolean, pages: PortalPage[] = PAGES) {
  const shown = pages.filter((p) => isAdmin || !p.admin);
  return GROUPS.map((g) => ({ group: g, pages: shown.filter((p) => p.group === g) })).filter((g) => g.pages.length > 0);
}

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
  if (kind === 'sets')
    return (
      <svg {...common}>
        <path d="M4 7h11M4 12h11M4 17h7" />
        <path d="M15 16.5l2 2 4-4.5" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}

/** 入口を横に並べてスライドで見る1列。見出し（title）の右に、端まで来たら押せなくなる ‹ › を出す */
function SlideRow({ title, children }: { title: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ prev: false, next: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdge({ prev: el.scrollLeft > 4, next: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  /** 入口1つ分（すき間を含む）だけ動かす */
  const go = (dir: 1 | -1) => {
    const el = ref.current;
    const tile = el?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const step = tile ? tile.offsetWidth + parseFloat(getComputedStyle(el).columnGap || '0') : el.clientWidth * 0.8;
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };
  return (
    <>
      <div className="portal-group-head">
        {title}
        {(edge.prev || edge.next) && (
          <span className="portal-arrows">
            <button type="button" aria-label="前の入口" disabled={!edge.prev} onClick={() => go(-1)}>
              ‹
            </button>
            <button type="button" aria-label="次の入口" disabled={!edge.next} onClick={() => go(1)}>
              ›
            </button>
          </span>
        )}
      </div>
      <div className="portal slide" ref={ref}>
        {children}
      </div>
    </>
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
        {portalGroups(isAdmin).map((g, i) => {
          const title = (
            <h2 id={'portal-g' + i} className="portal-group-title">
              {g.group}
            </h2>
          );
          const tiles = g.pages.map((p) => (
            <a key={p.href} className="portal-tile" href={p.href}>
              <span className={'portal-icon ' + p.icon}>
                <TileIcon kind={p.icon} />
              </span>
              <b>{p.title}</b>
              <span className="portal-foot">
                <span className="portal-open">開く →</span>
                {p.admin && <span className="portal-tag">管理者だけ</span>}
              </span>
            </a>
          ));
          return (
            <section key={g.group} className="portal-group" aria-labelledby={'portal-g' + i}>
              {SLIDE_GROUPS.has(g.group) ? (
                <SlideRow title={title}>{tiles}</SlideRow>
              ) : (
                <>
                  {title}
                  <div className="portal">{tiles}</div>
                </>
              )}
            </section>
          );
        })}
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
