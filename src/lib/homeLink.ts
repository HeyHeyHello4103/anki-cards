/**
 * 「ホームへ戻る」（a.home）を押したときの動き。勉強ホームのすべての「ホームへ戻る」と、共通テスト過去問演習の「ホームへ戻る」が、この1つを使う
 * （2026-12-31。docs/DESIGN.md「ホームへ戻る」）。過去問演習（kyotsu-kakomon）の src/home-link.ts と一字一句同じ。片方を変えたら、もう片方も同じに直す。
 *
 * 前は、単語帳の4ページで、index.html に直に書いた「戻る」（history.back）と、送ってから移る処理の2つが同じボタンに付いていて、
 * どちらもふつうのリンクの動きを止めていた。移る手段は history.back だけで、1つ前の履歴がホームでないときなどは、何度押しても動かなかった
 * （利用者の声「ホームへ戻るが反応しない」iPad・2026-12-31）。
 *
 * 押したとき：
 * 1. beforeHome で登録した処理（単語帳：まだ送っていない記録と今日の残り）が待つものを返したら、それを待つ（長くても WAIT_MS）。
 *    待つものがなければ、押したその場で移る。待っているあいだにもう一度押したら、待たずに移る。
 * 2. 1つ前の履歴がホームなら history.back（ブラウザが残しておいたホームの画面が出るので、読み込み直すより速い）。そうでなければホームを開く。
 * 3. history.back のあと STAY_MS たってもこのページのままなら（戻れなかった）、ホームを開く。
 *    押したその場で移り始めたあとは、STAY_MS のあいだ押しても移り直さない（読み込み中のホームを何度も読み込み直さない）。
 *    待ったあとに移り始めたときは、次に押したらすぐホームを開き直す（押した操作の外で移るのをブラウザが止めても、次の1回で移れるように）。
 * Ctrl・⌘・Shift・Alt・中ボタン（別のタブ・別の窓で開く）と、同じページの中へのリンク（ホームの中の画面の「#/」）は、ふつうのリンクのまま。
 * 押したら、ボタンを薄くして（aria-busy）押せたことを見せる。ページに戻ってきたら（pageshow）、元に戻して、また押せるようにする。
 */

/** 送るのを待つ上限・history.back で戻れなかったとみなすまで（ミリ秒） */
export const WAIT_MS = 1500;
export const STAY_MS = 2500;

type Before = () => Promise<unknown> | null | undefined | void;
interface NavEntry {
  url: string | null;
}
interface NavLike {
  currentEntry: { index: number } | null;
  entries: () => NavEntry[];
}

let before: Before | null = null;

/** ページを移る操作（テストで差しかえる） */
export const move = {
  open: (href: string): void => location.assign(href),
  back: (): void => history.back(),
};

/** 移る前に待つ処理を登録する（待つものがなければ何も返さない。そのときは押したその場で移る） */
export function beforeHome(fn: Before | null): void {
  before = fn;
}

const pathOf = (u: URL): string => u.pathname.replace(/index\.html$/, '');
const samePage = (a: URL, b: URL): boolean => a.origin === b.origin && pathOf(a) === pathOf(b);

/** 1つ前の履歴がホームか。Navigation API があれば1つ前の履歴そのものを見る。なければ、来たページ（referrer）と履歴の数で決める */
export function backIsHome(home: URL): boolean {
  try {
    const nav = (window as unknown as { navigation?: NavLike }).navigation;
    const cur = nav?.currentEntry;
    if (nav && cur && typeof nav.entries === 'function') {
      const prev = nav.entries()[cur.index - 1];
      return !!prev?.url && samePage(new URL(prev.url), home);
    }
  } catch {
    // 読めなければ下の決め方
  }
  try {
    return !!document.referrer && samePage(new URL(document.referrer), home) && history.length > 1;
  } catch {
    return false;
  }
}

/** a（ホームへ戻るリンク）に、押したときの動きを付ける。同じリンクに2回付けても1回分。返した関数で外す（画面から消える部品のとき） */
export function wireHomeLink(a: HTMLAnchorElement): () => void {
  if (a.dataset.homeLink) return () => {};
  a.dataset.homeLink = '1';
  /** 待っているか・押したその場で移り始めた時刻（まだなら 0）・待ったあとに移り始めたか・戻れなかったときの見張り */
  let waiting = false;
  let wentAt = 0;
  let wentLater = false;
  let stay: ReturnType<typeof setTimeout> | undefined;

  const went = (inTap: boolean) => {
    wentAt = inTap ? Date.now() : 0;
    wentLater = !inTap;
  };
  const open = (home: URL, inTap: boolean) => {
    went(inTap);
    move.open(home.href);
  };
  const leave = (home: URL, inTap: boolean) => {
    waiting = false;
    if (backIsHome(home)) {
      went(inTap);
      move.back();
      clearTimeout(stay);
      stay = setTimeout(() => open(home, false), STAY_MS);
    } else open(home, inTap);
  };
  const reset = () => {
    waiting = false;
    wentAt = 0;
    wentLater = false;
    clearTimeout(stay);
    a.removeAttribute('aria-busy');
    a.style.opacity = '';
  };
  // 戻った先がこのページの中の履歴（# など）だったら、すぐホームを開く
  const onPop = () => {
    if (wentAt || wentLater) open(new URL(a.href), false);
  };
  // ブラウザが残しておく前に見張りを止め、戻ってきたら元に戻す
  const onHide = () => clearTimeout(stay);
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const home = new URL(a.href);
    if (samePage(home, new URL(location.href))) return;
    e.preventDefault();
    a.setAttribute('aria-busy', 'true');
    a.style.opacity = '0.5';
    if (wentAt && Date.now() - wentAt < STAY_MS) return;
    if (wentAt || wentLater) return open(home, true);
    if (waiting) return leave(home, true);
    let wait: Promise<unknown> | null | undefined | void = null;
    try {
      wait = before?.();
    } catch {
      wait = null;
    }
    if (!wait) return leave(home, true);
    waiting = true;
    void Promise.race([Promise.resolve(wait).catch(() => {}), new Promise((r) => setTimeout(r, WAIT_MS))]).then(() => {
      if (waiting) leave(home, false);
    });
  };
  window.addEventListener('popstate', onPop);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('pageshow', reset);
  a.addEventListener('click', onClick);
  return () => {
    reset();
    window.removeEventListener('popstate', onPop);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('pageshow', reset);
    a.removeEventListener('click', onClick);
    delete a.dataset.homeLink;
  };
}

/** ページの中の「ホームへ戻る」（a.home）全部に付ける */
export function wireHomeLinks(root: ParentNode = document): void {
  root.querySelectorAll<HTMLAnchorElement>('a.home').forEach(wireHomeLink);
}
