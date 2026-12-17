import { signOut } from 'firebase/auth';
import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Countdowns } from '../components/Countdowns';
import { YoubouSheet } from '../components/YoubouSheet';
import { auth } from '../lib/firebase';
import { useTheme, type Theme } from '../lib/theme';
import { PAGE_ANY, PREFILL_KEY, readPrefill, type YoubouPrefill } from '../lib/youbou';
import {
  move,
  NAME_MAX,
  nameOf,
  readLocalLayout,
  rename,
  reorderGroup,
  saveLayout,
  setHidden,
  shownPages,
  sortPages,
  syncLayout,
  type HomeLayout,
} from '../lib/homeLayout';

/** 今日やること（docs/TODAY.md）。過去問セットの一覧の読み込みなどを含むので、入口とは別に読み込む */
const TodayList = lazy(() => import('../today/TodayList').then((m) => ({ default: m.TodayList })));
const ClaudeLeft = lazy(() => import('../components/ClaudeLeft').then((m) => ({ default: m.ClaudeLeft })));

/**
 * 共通ホーム（#/）。同じログイン・同じ利用者の名簿を使うページへの入口。
 * 暗記カード本体（セット一覧・統計・設定）は出さない（#/cards などで開けば今までどおり動く。カードと記録も消していない）。
 * 入口の部分ではカードのデータを読み込まない。入口の上の「今日やること」（本人の希望・2026-12-11。src/today/TodayList.tsx）だけは、
 * 記録から「済み」を付けるため、ログインの確認が終わってから（sync）今日のリスト・過去問セット・暗記カードの残りを読む。
 * 見た目は「勉強ホーム デザイン案」の案A（タイルを大きく。本人が選んだ・2026-12-04）。
 * タイルの説明文は出さない（本人の希望・2026-12-05）。
 * 入口は内容ごと（問題演習・暗記カード・解説・資料）にまとめて並べる（本人の希望・2026-12-06）。見出しの文字は出さない（本人の希望・2026-12-06）。
 * 暗記カード・問題演習・リスニングは縦に並べず、横にスライドして見る（本人の希望・2026-12-06／2026-12-09。SLIDE_GROUPS）。
 * 入口の幅はどの列でも同じ（本人の希望・2026-12-09「タブの横幅揃えて」。幅は styles.css の --portal-tile-w）。
 * 入口を長押しすると、並べ替え（そのまま動かす）と名前の変更・非表示（指を離すと出るメニュー）ができる。
 * 非表示にした入口は、入口の下の「非表示の一覧（n）」から戻す（本人の希望・2026-12-11）。
 * 自分の画面だけに効き、アカウントに保存する（本人の希望・2026-12-06。src/lib/homeLayout.ts）。
 * いちばん下の「要望を送る」で、サイトへの要望を送れる（本人の希望・2026-12-10。docs/YOUBOU.md）。
 */

/** 共通テストの1日目（年度が変わったら書き換える）。この日を過ぎると日数は出さない。自分で足す目標は src/lib/homeGoals.ts */
export const KYOTSU_DATE = '2027-01-16';

type Icon = 'cards' | 'exam' | 'compass' | 'listen';

/** 入口を内容で分ける（本人の希望・2026-12-06「問題演習、暗記カードみたいな感じで」）。この順に並べる */
export const GROUPS = ['問題演習', '暗記カード', 'リスニング', '解説・資料'] as const;
export type Group = (typeof GROUPS)[number];

/** 横にスライドして見る分け方（本人の希望・2026-12-06「暗記カードのやつ、縦に繋げずに横にスライド式に」）。
 *  問題演習も同じ見せ方にする（本人の希望・2026-12-09「勉強ホームの演習二つもスライド式に。暗記カードみたいに」）。
 *  次の入口が少しのぞくので、続きがあることが分かる。マウスで使う端末では列の右上に ‹ › も出す */
export const SLIDE_GROUPS: ReadonlySet<Group> = new Set<Group>(['問題演習', '暗記カード', 'リスニング']);

/** external：サイトの外（claude.ai のアーティファクトなど）。新しいタブで開く */
export type PortalPage = { title: string; href: string; icon: Icon; group: Group; admin?: boolean; external?: boolean };
export const PAGES: PortalPage[] = [
  { title: '共通テスト過去問演習', href: '../kyotsu-kakomon/', icon: 'exam', group: '問題演習' },
  // 羅針盤の問題から自分で作る演習セット（docs/KAKOSET.md）。利用者みんなに出す。
  // アイコンは共通テスト過去問演習と同じ（本人の希望・2026-12-06）
  { title: '過去問セット', href: '#/sets', icon: 'exam', group: '問題演習' },
  // 暗記カードの並びは 和文英訳 → 古文単語330 → 地理（本人の希望・2026-12-06）
  { title: '英語 復習カード', href: './wabun/', icon: 'cards', group: '暗記カード' },
  // 古文単語330（単語・例文・付録）と精選漢文（句形・重要語・語句・例文・基礎。2026-12-13）。docs/KOBUN330.md。利用者みんなに出す（本人の希望・2026-12-06）
  { title: '古文・漢文 復習カード', href: './kobun330/', icon: 'cards', group: '暗記カード' },
  // 地理プリント一問一答・生産品の特徴・国の特徴・統計の指標（docs/CHIRI.md）
  { title: '地理 一問一答カード', href: './chiri/', icon: 'cards', group: '暗記カード' },
  // 共通テスト過去問演習で×を付けた判断の根拠から作るカード（下書きを確かめて追加。docs/MACHIGAI.md）
  { title: 'まちがいカード', href: '#/machigai', icon: 'cards', group: '暗記カード' },
  // 過去問演習の判断の根拠から作った一問一答（docs/ICHIMON.md）。試作のあいだは入口を管理者にだけ出す（2026-12-15。今は生物の2025・2026年だけ）
  { title: '共通テスト 一問一答カード', href: './ichimon/', icon: 'cards', group: '暗記カード', admin: true },
  // リスニング（本人の希望・2026-12-09「勉強ホームにおけん？」）。プレーヤーはサイトに移した（listen/。docs/LISTEN.md。音声と設問は暗号化）。
  // 入口は利用者みんなに出す（本人の希望・2026-12-11「管理者以外も見れるようにして」）。キムタツ2冊は管理者だけ（src/listen/bridge.ts）
  { title: '東大リスニング', href: './listen/', icon: 'listen', group: 'リスニング' },
  // キムタツSuper 復習ノート（アーティファクト）の入口は外した（本人の希望・2026-12-09「Super復習ノートいらんから消して」）
  // 管理者が自分で使うページなので、入口は管理者にだけ出す（docs/RASHINBAN.md）
  { title: '受験の羅針盤', href: './rashinban/', icon: 'compass', group: '解説・資料', admin: true },
];

/** 見せる入口を内容ごとにまとめる。入口が1つもない分け方は出さない */
export function portalGroups(isAdmin: boolean, pages: PortalPage[] = PAGES) {
  const shown = pages.filter((p) => isAdmin || !p.admin);
  return GROUPS.map((g) => ({ group: g, pages: shown.filter((p) => p.group === g) })).filter((g) => g.pages.length > 0);
}

/** 要望の「どのページ」の選び肢（保存するのは元の名前）。決めない・勉強ホーム・見せている入口の順 */
export function youbouPages(isAdmin: boolean, label: (p: PortalPage) => string = (p) => p.title) {
  return [
    { value: PAGE_ANY, label: PAGE_ANY },
    { value: '勉強ホーム', label: '勉強ホーム' },
    ...portalGroups(isAdmin).flatMap((g) => g.pages.map((p) => ({ value: p.title, label: label(p) }))),
  ];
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
  if (kind === 'listen')
    return (
      <svg {...common}>
        <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
        <rect x="3" y="14" width="4" height="7" rx="1.5" />
        <rect x="17" y="14" width="4" height="7" rx="1.5" />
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

/** 入口を横に並べてスライドで見る1列。はみ出しているときは列の右上に、端まで来たら押せなくなる ‹ › を出す */
function SlideRow({ group, dragging, children }: { group: Group; dragging: boolean; children: ReactNode }) {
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
      {(edge.prev || edge.next) && (
        <div className="portal-group-head">
          <span className="portal-arrows">
            <button type="button" aria-label="前の入口" disabled={!edge.prev} onClick={() => go(-1)}>
              ‹
            </button>
            <button type="button" aria-label="次の入口" disabled={!edge.next} onClick={() => go(1)}>
              ›
            </button>
          </span>
        </div>
      )}
      <div className={'portal slide' + (dragging ? ' dragging' : '')} data-group={group} ref={ref}>
        {children}
      </div>
    </>
  );
}

/** 入口の中身（アイコン・名前・「開く」）。動かしているあいだ指についてくる写しにも使う */
function TileBody({ page, name }: { page: PortalPage; name: string }) {
  return (
    <>
      <span className={'portal-icon ' + page.icon}>
        <TileIcon kind={page.icon} />
      </span>
      <b>{name}</b>
      <span className="portal-foot">
        <span className="portal-open">開く →</span>
        {page.admin && <span className="portal-tag">管理者だけ</span>}
      </span>
    </>
  );
}

/** 長押しとみなすまでの時間と、それまでに指がこれ以上動いたら（スクロール・スライド）やめる距離 */
const LONG_MS = 450;
const SLOP = 8;
/** スライドする列で、端からこの幅に指が来たら列を送る */
const EDGE = 44;

type Press = {
  href: string;
  group: Group;
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  el: HTMLElement;
  timer: number;
  raf: number;
  lifted: boolean;
  dragging: boolean;
  dx: number;
  dy: number;
  ids: string[];
};
type Drag = { group: Group; href: string; ids: string[]; x: number; y: number; w: number; h: number };

export function Portal({ uid, name, isAdmin, sync = false }: { uid: string; name: string; isAdmin: boolean; sync?: boolean }) {
  const [layout, setLayout] = useState<HomeLayout>(() => readLocalLayout(uid));
  // ログインの確認が終わってから（sync）アカウントと合わせる。確認の前は、この端末の写しで出す
  useEffect(() => {
    if (!sync) return;
    let alive = true;
    syncLayout(uid, readLocalLayout(uid)).then(
      (l) => {
        if (alive && l) setLayout(l);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [uid, sync]);
  const commit = (next: HomeLayout) => {
    setLayout(next);
    saveLayout(uid, next).then(
      (v) => setLayout((cur) => (cur.order === next.order && cur.names === next.names && cur.hidden === next.hidden ? v : cur)),
      () => {},
    );
  };

  const sorted = sortPages(PAGES, layout.order);
  // 並べ替えは隠した入口も含めた並びで保存する（隠した入口の位置を残し、戻すと元の場所に出るように）
  const allHrefs = portalGroups(isAdmin, sorted).flatMap((g) => g.pages.map((p) => p.href));
  const groups = portalGroups(isAdmin, shownPages(sorted, layout.hidden));
  const hiddenSet = new Set(layout.hidden);
  const hiddenPages = portalGroups(isAdmin, sorted).flatMap((g) => g.pages.filter((p) => hiddenSet.has(p.href)));
  const [held, setHeld] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [youbou, setYoubou] = useState(false);
  const [youbouInit, setYoubouInit] = useState<YoubouPrefill | null>(null);
  const press = useRef<Press | null>(null);
  const suppressClick = useRef(false);
  /** メニューを開いた時刻。指を離した直後のクリックは、開いたばかりのメニューの背景に当たるので、そのあいだは閉じない */
  const openedAt = useRef(0);
  const closeSoon = () => performance.now() - openedAt.current > 400;
  const live = useRef({ groups, layout, allHrefs });
  live.current = { groups, layout, allHrefs };

  // 暗記カードの「このカードは変」から来たら、要望を送る窓をその書きかけで開く（src/lib/youbou.ts の readPrefill。2026-12-17 見た目の統一）。
  // ログインの確認（sync）のあと、管理者だけのページを選べるかが分かってから読む。読んだらすぐ消す（読み込み直しでまた開かないように）
  useEffect(() => {
    if (!sync) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(PREFILL_KEY);
      if (raw === null) return;
      sessionStorage.removeItem(PREFILL_KEY);
    } catch {
      return;
    }
    const p = readPrefill(
      raw,
      youbouPages(isAdmin).map((x) => x.value),
    );
    if (!p) return;
    setYoubouInit(p);
    setYoubou(true);
  }, [sync, isAdmin]);

  /** 見出し1つの中の並びを ids にして保存する */
  const commitGroup = (ids: string[]) => {
    const { layout: l, allHrefs: all } = live.current;
    commit({ ...l, order: reorderGroup(all, ids) });
  };

  /** 指（マウス）の下にある、同じ見出しの別の入口の場所へ動かす */
  const retarget = (p: Press) => {
    const box = document.querySelector<HTMLElement>(`[data-group="${p.group}"]`);
    if (!box) return;
    for (const t of box.querySelectorAll<HTMLElement>('[data-href]')) {
      const h = t.dataset.href as string;
      if (h === p.href) continue;
      const r = t.getBoundingClientRect();
      if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) continue;
      const next = move(p.ids, p.ids.indexOf(p.href), p.ids.indexOf(h));
      if (next !== p.ids) {
        p.ids = next;
        setDrag((d) => d && { ...d, ids: next });
      }
      return;
    }
  };

  const begin = (e: ReactPointerEvent<HTMLAnchorElement>, href: string, group: Group) => {
    suppressClick.current = false;
    if ((e.pointerType === 'mouse' && e.button !== 0) || press.current) return;
    const p: Press = {
      href,
      group,
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      x: e.clientX,
      y: e.clientY,
      el: e.currentTarget,
      timer: 0,
      raf: 0,
      lifted: false,
      dragging: false,
      dx: 0,
      dy: 0,
      ids: [],
    };
    press.current = p;
    // 動かしているあいだ、スライドする列の端に来たら列を送る
    const tick = () => {
      const box = document.querySelector<HTMLElement>(`[data-group="${p.group}"]`);
      if (box && box.classList.contains('slide')) {
        const r = box.getBoundingClientRect();
        const before = box.scrollLeft;
        if (p.x < r.left + EDGE) box.scrollLeft -= 10;
        else if (p.x > r.right - EDGE) box.scrollLeft += 10;
        if (box.scrollLeft !== before) retarget(p);
      }
      p.raf = requestAnimationFrame(tick);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      p.x = ev.clientX;
      p.y = ev.clientY;
      const dist = Math.hypot(p.x - p.x0, p.y - p.y0);
      if (!p.lifted) {
        if (dist > SLOP) end(false); // 長押しの前に動いた：ふつうのスクロール・スライド
        return;
      }
      if (!p.dragging) {
        if (dist < 6) return;
        p.dragging = true;
        const r = p.el.getBoundingClientRect();
        p.dx = p.x0 - r.left;
        p.dy = p.y0 - r.top;
        p.ids = live.current.groups.find((g) => g.group === p.group)?.pages.map((x) => x.href) ?? [p.href];
        setDrag({ group: p.group, href: p.href, ids: p.ids, x: r.left, y: r.top, w: r.width, h: r.height });
        p.raf = requestAnimationFrame(tick);
      }
      setDrag((d) => d && { ...d, x: p.x - p.dx, y: p.y - p.dy });
      retarget(p);
    };
    // 持ち上げたあとは、指の動きでページがスクロールしないようにする
    const onTouchMove = (ev: TouchEvent) => {
      if (p.lifted && ev.cancelable) ev.preventDefault();
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId === p.id) end(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === p.id) end(false);
    };
    const end = (released: boolean) => {
      clearTimeout(p.timer);
      cancelAnimationFrame(p.raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', onTouchMove);
      press.current = null;
      if (p.dragging) {
        commitGroup(p.ids);
        setDrag(null);
      } else if (p.lifted && released) {
        // 動かさずに離した：メニュー
        openedAt.current = performance.now();
        setMenu(p.href);
      }
      setHeld(null);
    };
    p.timer = window.setTimeout(() => {
      p.lifted = true;
      suppressClick.current = true;
      setHeld(p.href);
      try {
        navigator.vibrate?.(10);
      } catch {
        // 震えなくてもよい
      }
    }, LONG_MS);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
  };

  // メニュー・名前の欄・非表示の一覧は Esc で閉じる
  useEffect(() => {
    if (!menu && !renaming && !showHidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(null);
        setRenaming(null);
        setShowHidden(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, renaming, showHidden]);

  const pageOf = (href: string | null) => PAGES.find((p) => p.href === href) ?? null;
  const menuPage = pageOf(menu);
  const menuGroup = menuPage ? groups.find((g) => g.group === menuPage.group) : undefined;
  const menuIds = menuGroup ? menuGroup.pages.map((p) => p.href) : [];
  const menuAt = menu ? menuIds.indexOf(menu) : -1;
  const renamePage = pageOf(renaming);
  const dragPage = pageOf(drag?.href ?? null);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          勉強ホーム
        </a>
        {/* 上の帯は暗記カードの画面（CardApp）と同じ「ホーム｜管理」 */}
        <nav className="nav">
          <a href="#/" aria-current="page">
            ホーム
          </a>
          {isAdmin && <a href="#/admin/members">管理</a>}
        </nav>
      </header>
      <main className="stack portal-home">
        {/* 共通テストと自分で足した目標までの日数（src/components/Countdowns.tsx） */}
        <Countdowns uid={uid} sync={sync} kyotsu={KYOTSU_DATE} />
        {sync && (
          <Suspense fallback={null}>
            <TodayList uid={uid} />
          </Suspense>
        )}
        {/* 毎朝の Claude の案のトークンの残り。管理者だけ（src/components/ClaudeLeft.tsx） */}
        {sync && isAdmin && (
          <Suspense fallback={null}>
            <ClaudeLeft />
          </Suspense>
        )}
        {groups.map((g) => {
          const dragging = drag?.group === g.group;
          const pages = dragging ? drag.ids.map((h) => g.pages.find((p) => p.href === h)).filter((p): p is PortalPage => !!p) : g.pages;
          const tiles = pages.map((p) => (
            <a
              key={p.href}
              data-href={p.href}
              className={
                'portal-tile' + (held === p.href && !drag ? ' is-held' : '') + (drag?.href === p.href ? ' is-placeholder' : '')
              }
              href={p.href}
              {...(p.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              draggable={false}
              onPointerDown={(e) => begin(e, p.href, g.group)}
              onClick={(e) => {
                if (suppressClick.current) {
                  e.preventDefault();
                  suppressClick.current = false;
                }
              }}
              onContextMenu={(e) => {
                if (press.current?.lifted) e.preventDefault();
              }}
            >
              <TileBody page={p} name={nameOf(layout, p)} />
            </a>
          ));
          return (
            <section key={g.group} className="portal-group" aria-label={g.group}>
              {SLIDE_GROUPS.has(g.group) ? (
                <SlideRow group={g.group} dragging={dragging}>
                  {tiles}
                </SlideRow>
              ) : (
                <div className={'portal' + (dragging ? ' dragging' : '')} data-group={g.group}>
                  {tiles}
                </div>
              )}
            </section>
          );
        })}
        <p className="small muted portal-hint">入口を長押しすると、並べ替え・名前の変更・非表示ができます（自分の画面だけ）</p>
        {hiddenPages.length > 0 && (
          <button type="button" className="portal-hidden-link small" onClick={() => setShowHidden(true)}>
            非表示の一覧（{hiddenPages.length}）
          </button>
        )}
        {/* 要望を送る（本人の希望・2026-12-10。docs/YOUBOU.md）。表示・ログアウトと同じ並びの行 */}
        <div className="row small muted portal-youbou">
          <span>ほしい機能や、使いにくい所を送れます</span>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => setYoubou(true)}>
            要望を送る
          </button>
        </div>
        <ThemeRow />
        <div className="row small muted portal-account">
          <span>{name} でログイン中</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => signOut(auth)}>
            ログアウト
          </button>
        </div>
      </main>

      {drag && dragPage && (
        <div className="portal-tile portal-ghost" aria-hidden="true" style={{ left: drag.x, top: drag.y, width: drag.w, height: drag.h }}>
          <TileBody page={dragPage} name={nameOf(layout, dragPage)} />
        </div>
      )}

      {menuPage && (
        <div className="portal-sheet-bg" onClick={() => closeSoon() && setMenu(null)}>
          <div className="portal-sheet" role="dialog" aria-modal="true" aria-label={nameOf(layout, menuPage)} onClick={(e) => e.stopPropagation()}>
            <b className="portal-sheet-title">{nameOf(layout, menuPage)}</b>
            {layout.names[menuPage.href] && <span className="small muted">元の名前：{menuPage.title}</span>}
            <button
              type="button"
              className="btn block"
              onClick={() => {
                openedAt.current = performance.now();
                setRenaming(menuPage.href);
                setMenu(null);
              }}
            >
              名前を変える
            </button>
            <div className="portal-sheet-row">
              <button type="button" className="btn" disabled={menuAt <= 0} onClick={() => commitGroup(move(menuIds, menuAt, menuAt - 1))}>
                ← 前へ
              </button>
              <button
                type="button"
                className="btn"
                disabled={menuAt < 0 || menuAt >= menuIds.length - 1}
                onClick={() => commitGroup(move(menuIds, menuAt, menuAt + 1))}
              >
                後ろへ →
              </button>
            </div>
            {layout.names[menuPage.href] && (
              <button type="button" className="btn block" onClick={() => commit(rename(layout, menuPage.href, '', menuPage.title))}>
                元の名前に戻す
              </button>
            )}
            <button
              type="button"
              className="btn block"
              onClick={() => {
                commit(setHidden(layout, menuPage.href, true));
                setMenu(null);
              }}
            >
              非表示にする
            </button>
            <button type="button" className="btn block" onClick={() => setMenu(null)}>
              閉じる
            </button>
          </div>
        </div>
      )}

      {showHidden && hiddenPages.length > 0 && (
        <div className="portal-sheet-bg" onClick={() => setShowHidden(false)}>
          <div className="portal-sheet" role="dialog" aria-modal="true" aria-label="非表示の一覧" onClick={(e) => e.stopPropagation()}>
            <b className="portal-sheet-title">非表示の一覧</b>
            <span className="small muted">戻すと、元の場所に出ます。記録は消えていません。</span>
            <ul className="portal-hidden-list">
              {hiddenPages.map((p) => (
                <li key={p.href}>
                  <span>{nameOf(layout, p)}</span>
                  <button type="button" className="btn small" onClick={() => commit(setHidden(layout, p.href, false))}>
                    戻す
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn block" onClick={() => setShowHidden(false)}>
              閉じる
            </button>
          </div>
        </div>
      )}

      <YoubouSheet
        open={youbou}
        onClose={() => {
          setYoubou(false);
          setYoubouInit(null);
        }}
        pages={youbouPages(isAdmin, (p) => nameOf(layout, p))}
        initial={youbouInit}
      />

      {renamePage && (
        <div className="portal-sheet-bg" onClick={() => closeSoon() && setRenaming(null)}>
          <form
            className="portal-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="名前を変える"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget).get('name');
              commit(rename(layout, renamePage.href, typeof v === 'string' ? v : '', renamePage.title));
              setRenaming(null);
            }}
          >
            <b className="portal-sheet-title">名前を変える</b>
            <input type="text" name="name" defaultValue={nameOf(layout, renamePage)} maxLength={NAME_MAX} autoFocus aria-label="入口の名前" />
            <span className="small muted">空にすると元の名前（{renamePage.title}）に戻ります。自分の画面だけに効きます。</span>
            <div className="portal-sheet-row">
              <button type="button" className="btn" onClick={() => setRenaming(null)}>
                やめる
              </button>
              <button type="submit" className="btn primary">
                保存
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const THEMES: { t: Theme; label: string }[] = [
  { t: 'light', label: 'ライト' },
  { t: 'dark', label: 'ダーク' },
  { t: 'auto', label: '端末に合わせる' },
];

/** 表示の明るさ。共通テスト過去問演習・暗記カード・受験の羅針盤にも同じ設定が効く（src/lib/theme.ts） */
function ThemeRow() {
  const [theme, setTheme] = useTheme();
  return (
    <div className="row small muted portal-theme">
      <span>表示</span>
      <div className="segmented three" role="group" aria-label="表示の明るさ">
        {THEMES.map(({ t, label }) => (
          <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
