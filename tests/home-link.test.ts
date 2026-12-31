// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 「ホームへ戻る」の動き（src/lib/homeLink.ts。全ページ共通・過去問演習の src/home-link.ts と一字一句同じ）
type Mod = typeof import('../src/lib/homeLink');
let m: Mod;
let opened: string[], backs: number;
/** 前に開いたページの動きを外す（ページを移ったのと同じ） */
let offPrev = () => {};
const ORIGIN = location.origin;

/** ページを開く（path に置き、ホームへ戻るリンクを1つ置いて動きを付ける）。prev は1つ前の履歴の場所（Navigation API があるブラウザ） */
async function page(o: { path?: string; href?: string; prev?: string | null; nav?: boolean; referrer?: string; len?: number } = {}) {
  offPrev();
  vi.resetModules();
  m = await import('../src/lib/homeLink');
  opened = [];
  backs = 0;
  m.move.open = (h) => void opened.push(h.replace(ORIGIN, ''));
  m.move.back = () => void backs++;
  history.replaceState(null, '', o.path ?? '/anki-cards/kobun330/');
  const nav = o.nav === false ? undefined : {
    currentEntry: { index: o.prev === null ? 0 : 1 },
    entries: () => (o.prev === null ? [{ url: location.href }] : [{ url: ORIGIN + (o.prev ?? '/anki-cards/#/') }, { url: location.href }]),
  };
  Object.defineProperty(window, 'navigation', { configurable: true, value: nav });
  Object.defineProperty(document, 'referrer', { configurable: true, get: () => o.referrer ?? '' });
  Object.defineProperty(history, 'length', { configurable: true, get: () => o.len ?? 2 });
  document.body.innerHTML = `<a class="home" href="${o.href ?? '../'}">ホームへ戻る</a>`;
  const a = document.querySelector('a.home') as HTMLAnchorElement;
  const off = m.wireHomeLink(a);
  offPrev = off;
  const tap = (more: MouseEventInit = {}) => {
    const e = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...more });
    a.dispatchEvent(e);
    return e;
  };
  return { a, tap, off };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  offPrev();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('どこへ移るか', () => {
  it('1つ前の履歴がホームなら「戻る」（ブラウザが残しておいたホームが出る）', async () => {
    const { tap } = await page();
    expect(tap().defaultPrevented).toBe(true);
    expect([backs, opened]).toEqual([1, []]);
  });
  it('1つ前の履歴がホームでない・前の履歴がないときは、ホームを開く（前は何度押しても動かなかった）', async () => {
    for (const prev of ['/anki-cards/kobun330/', '/kyotsu-kakomon/', '/anki-cards/listen/#x', null]) {
      const { tap, off } = await page({ prev, referrer: ORIGIN + '/anki-cards/' });
      tap();
      expect([backs, opened]).toEqual([0, ['/anki-cards/']]);
      off();
    }
  });
  it('Navigation API がないブラウザは、来たページ（referrer）と履歴の数で決める', async () => {
    const back = await page({ nav: false, referrer: ORIGIN + '/anki-cards/', len: 3 });
    back.tap();
    expect([backs, opened]).toEqual([1, []]);
    back.off();
    for (const o of [{ referrer: ORIGIN + '/anki-cards/', len: 1 }, { referrer: '' }, { referrer: ORIGIN + '/kyotsu-kakomon/' }, { referrer: 'https://example.com/anki-cards/' }]) {
      const p = await page({ nav: false, ...o });
      p.tap();
      expect([backs, opened]).toEqual([0, ['/anki-cards/']]);
      p.off();
    }
  });
  it('過去問演習からは、勉強ホームへ（同じ決め方）', async () => {
    const { tap } = await page({ path: '/kyotsu-kakomon/', href: '../anki-cards/', prev: '/anki-cards/' });
    tap();
    expect(backs).toBe(1);
    const other = await page({ path: '/kyotsu-kakomon/', href: '../anki-cards/', prev: '/kyotsu-kakomon/#/x' });
    other.tap();
    expect(opened).toEqual(['/anki-cards/']);
  });
  it('「戻る」で STAY_MS たってもこのページのままなら、ホームを開く。戻った先がこのページの中の履歴なら、すぐ開く', async () => {
    await page().then((p) => p.tap());
    vi.advanceTimersByTime(m.STAY_MS - 1);
    expect(opened).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(opened).toEqual(['/anki-cards/']);
    await page().then((p) => p.tap());
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(opened).toEqual(['/anki-cards/']);
  });
  it('ページを離れたら見張りを止め、戻ってきたら（pageshow）元の見た目に戻して、また押せる', async () => {
    const { a, tap } = await page();
    tap();
    expect([a.getAttribute('aria-busy'), a.style.opacity]).toEqual(['true', '0.5']);
    window.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(m.STAY_MS * 2);
    expect(opened).toEqual([]);
    window.dispatchEvent(new Event('pageshow'));
    expect([a.getAttribute('aria-busy'), a.style.opacity]).toEqual([null, '']);
    tap();
    expect(backs).toBe(2);
  });
});

describe('押し方', () => {
  it('Ctrl・⌘・Shift・Alt・中ボタン（別のタブ・別の窓）は、ふつうのリンクのまま', async () => {
    const { tap } = await page();
    for (const more of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) expect(tap(more).defaultPrevented).toBe(false);
    expect([backs, opened]).toEqual([0, []]);
  });
  it('同じページの中へのリンク（ホームの中の画面の「#/」）は、ふつうのリンクのまま', async () => {
    const { tap } = await page({ path: '/anki-cards/#/sets', href: '#/' });
    expect(tap().defaultPrevented).toBe(false);
    expect([backs, opened]).toEqual([0, []]);
  });
  it('押したその場で移り始めたら、STAY_MS のあいだは押しても移り直さない（何度も読み込み直さない）。過ぎたら開き直す', async () => {
    const { tap } = await page({ prev: null });
    tap();
    tap();
    expect(opened).toHaveLength(1);
    vi.advanceTimersByTime(m.STAY_MS);
    tap();
    expect(opened).toHaveLength(2);
    const back = await page();
    back.tap();
    back.tap();
    expect([backs, opened]).toEqual([1, []]);   // 「戻る」を2回すると2つ前まで戻ることがあるので、続けては呼ばない
  });
  it('同じリンクに2回付けても1回分。外したら何もしない', async () => {
    const { a, tap, off } = await page();
    m.wireHomeLink(a);
    tap();
    expect(backs).toBe(1);
    off();
    window.dispatchEvent(new Event('pageshow'));
    expect(tap().defaultPrevented).toBe(false);
    expect(backs).toBe(1);
  });
});

describe('移る前に待つもの（beforeHome。単語帳は、まだ送っていない記録）', () => {
  it('待つものがあれば待ってから移る。長くても WAIT_MS', async () => {
    const { tap } = await page({ prev: null });
    let done!: () => void;
    m.beforeHome(() => new Promise<void>((r) => (done = r)));
    tap();
    expect(opened).toEqual([]);
    done();
    await vi.advanceTimersByTimeAsync(0);
    expect(opened).toEqual(['/anki-cards/']);
    const slow = await page({ prev: null });
    m.beforeHome(() => new Promise(() => {}));
    slow.tap();
    await vi.advanceTimersByTimeAsync(m.WAIT_MS - 1);
    expect(opened).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(opened).toEqual(['/anki-cards/']);
  });
  it('待つものがなければ、押したその場で移る', async () => {
    const { tap } = await page({ prev: null });
    m.beforeHome(() => null);
    tap();
    expect(opened).toEqual(['/anki-cards/']);
  });
  it('待っているあいだにもう一度押したら、待たずに移る（1回だけ）', async () => {
    const { tap } = await page();
    m.beforeHome(() => new Promise(() => {}));
    tap();
    expect(backs).toBe(0);
    tap();
    expect(backs).toBe(1);
    await vi.advanceTimersByTimeAsync(m.WAIT_MS * 2);
    expect(backs).toBe(1);
  });
  it('待ったあとに移り始めたときは、次に押したらすぐ開き直す（押した操作の外で移るのをブラウザが止めても、次の1回で移れる）', async () => {
    const { tap } = await page({ prev: null });
    m.beforeHome(() => Promise.resolve());
    tap();
    await vi.advanceTimersByTimeAsync(0);
    expect(opened).toHaveLength(1);
    tap();
    expect(opened).toHaveLength(2);
  });
  it('待つ処理が失敗しても（例外・失敗の Promise）、移る', async () => {
    const a = await page({ prev: null });
    m.beforeHome(() => {
      throw new Error('x');
    });
    a.tap();
    expect(opened).toEqual(['/anki-cards/']);
    const b = await page({ prev: null });
    m.beforeHome(() => Promise.reject(new Error('x')));
    b.tap();
    await vi.advanceTimersByTimeAsync(0);
    expect(opened).toEqual(['/anki-cards/']);
  });
});
