import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import type { AccountDoc, Card, Deck, PageDef, Rec } from '../../src/cards/types';

/**
 * 単語帳の共通の関数（src/cards/）のテストの道具。ページの HTML（jsdom）に関数を読み込み、時刻とアカウントは作りものにする。
 * 使うテストの先頭に // @vitest-environment jsdom を書き、afterEach(closeCards) を呼ぶ
 */

export const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'] as const;
export type PageName = (typeof PAGES)[number];
export const htmlOf = (p: string): string => readFileSync(new URL('../../' + p + '/index.html', import.meta.url), 'utf8');
/** ページの本体（<script id="app">） */
export const scriptOf = (p: string): string => {
  const m = /<script type="text\/x-[a-z0-9]+" id="app">\n([\s\S]*?)<\/script>/.exec(htmlOf(p));
  if (!m) throw new Error('本体がありません: ' + p);
  return m[1];
};

export const DAY = 86_400_000, HOUR = 3_600_000, MIN = 60_000;
/** 日本時間の時刻（12月は2026年、1〜11月は2027年） */
export const at = (m: number, d: number, h = 0, min = 0): number => new Date(m >= 12 ? 2026 : 2027, m - 1, d, h, min).getTime();

/* ---------- 開く・閉じる ---------- */

type Listener = [EventTarget, string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined];
let listeners: Listener[] = [];

/** ページの HTML を置き、時計を now に止める。端末の保存は、前に開いたときのまま（消すのは closeCards） */
export function openHtml(p: PageName, now: number): void {
  leave();
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(now);
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(htmlOf(p)) as RegExpExecArray;
  document.body.innerHTML = body[1].replace(/<script[\s\S]*?<\/script>/g, '');
  Element.prototype.scrollIntoView = () => {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  window.matchMedia = ((q: string) => ({ matches: keyboard, media: q })) as typeof window.matchMedia;
  for (const target of [document, window] as EventTarget[]) {
    const add = target.addEventListener;
    vi.spyOn(target, 'addEventListener').mockImplementation((type, fn, opt) => {
      if (fn) listeners.push([target, type, fn, opt]);
      add.call(target, type, fn, opt);
    });
  }
  vi.resetModules();
}
/** ページを離れる（端末の保存・アカウントはそのまま） */
function leave(): void {
  for (const [target, type, fn, opt] of listeners) target.removeEventListener(type, fn, opt);
  listeners = [];
  vi.restoreAllMocks();
  if (vi.isFakeTimers()) vi.clearAllTimers();
  visible('visible');
}
/** テストのあと片づけ */
export function closeCards(): void {
  leave();
  vi.useRealTimers();
  delete (window as { claude?: unknown }).claude;
  localStorage.clear();
  sessionStorage.clear();
  keyboard = true;
  document.body.innerHTML = '';
}

let keyboard = true;
/** マウスとキーボードのあるパソコンか */
export const setKeyboard = (on: boolean): void => {
  keyboard = on;
};
let seen: DocumentVisibilityState = 'visible';
/** 画面を離れる・戻る */
export function visible(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => seen });
  if (seen === state) return;
  seen = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

/* ---------- src/cards/ を読み込む ---------- */

/** src/cards/ の全部のファイル（開くたびに、はじめから読み込み直す） */
export async function loadCards() {
  const [state, decks, intervals, limits, today, senses, grade, records, report, account, backup, view, screen, input, app, text] = await Promise.all([
    import('../../src/cards/state'), import('../../src/cards/decks'), import('../../src/cards/intervals'), import('../../src/cards/limits'),
    import('../../src/cards/today'), import('../../src/cards/senses'), import('../../src/cards/grade'), import('../../src/cards/records'),
    import('../../src/cards/report'), import('../../src/cards/account'), import('../../src/cards/backup'), import('../../src/cards/view'),
    import('../../src/cards/screen'), import('../../src/cards/input'), import('../../src/cards/app'), import('../../src/cards/text'),
  ]);
  return { ...{ decks, intervals, limits, today, senses, grade, records, report, account, backup, view, screen, input, app, text }, mod: state, st: state.state, SRS: state.SRS, SEC: state.SEC, IMP: state.IMP, STA: state.STA, UNDONE: state.UNDONE };
}
export type Cards = Awaited<ReturnType<typeof loadCards>>;

/** 決まった並びの乱数（0〜n-1）。同じ seed なら毎回同じ並び。約21億回で一回り（かけ算が 2^53 を超えると桁が落ちて、すぐ同じ並びに戻るので、小さい 48271 をかける） */
export const random = (seed: number) => (n: number): number => (seed = (seed * 48271) % 2147483647) % n;

/** 見本のカード n 枚（pre-0 から） */
export const cards = (pre: string, n: number, more: Partial<Card> | ((i: number) => Partial<Card>) = {}): Card[] =>
  Array.from({ length: n }, (_, i) => ({ id: pre + '-' + i, q: '問' + i, a: '答' + i, ...(typeof more === 'function' ? more(i) : more) }));
export const deck = (key: string, cs: Card[], more: Partial<Deck> = {}): Deck => ({ key, name: 'デッキ' + key, cards: cs, ...more });
export const rec = (more: Partial<Rec> = {}): Rec => ({ due: 0, iv: 1, ef: 2.5, reps: 1, lapses: 0, first: 1, last: 1, g: 2, ...more });

export interface Opened extends Cards {
  /** 見えている文字 */
  text$: (sel: string) => string;
  $: <T extends HTMLElement = HTMLElement>(sel: string) => T;
  key: (key: string, more?: KeyboardEventInit) => KeyboardEvent;
  /** この端末の控え */
  disk: () => Record<string, Rec>;
}

/** 作りもののページを開く（HTML は地理のもの）。デッキは decks、違いは def */
export async function openCards(o: { decks: Deck[]; now?: number; srs?: Record<string, Rec>; def?: Partial<PageDef>; loaded?: boolean }): Promise<Opened> {
  openHtml('chiri', o.now ?? at(12, 30, 20));
  if (o.srs) localStorage.setItem((o.def?.app ?? 'x-cards') + '-v1', JSON.stringify(o.srs));
  const c = await loadCards();
  c.app.openPage({
    app: 'x-cards', docs: 'x-', shards: 4, decks: () => o.decks, fixWindows: [[0, 4, 10]], levelAt: {}, report: 'each',
    face: (card, sense) => ({ left: '<span>' + card.id + '</span>', front: '<p class="fcq">' + card.q + '</p>', ans: [c.screen.answer(sense, '答え', String(card.a))] }),
    list: () => {
      const cs = c.screen.findCards((x) => x.q + ' ' + x.a);
      return { cards: cs, html: c.screen.listBySec(cs, (x) => c.screen.listRow(x.q, '', x.a)) };
    },
    ...o.def,
  });
  if (o.loaded !== false) {
    c.st.ready = true;
    c.app.decksLoaded();
  }
  return { ...c, ...dom(), disk: () => JSON.parse(localStorage.getItem((o.def?.app ?? 'x-cards') + '-v1') ?? '{}') as Record<string, Rec> };
}
export function dom() {
  const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => {
    const e = document.querySelector<T>(sel);
    if (!e) throw new Error('見つかりません: ' + sel);
    return e;
  };
  return {
    $,
    text$: (sel: string) => ($(sel).textContent ?? '').replace(/\s+/g, ' ').trim(),
    key: (key: string, more: KeyboardEventInit = {}) => {
      const code = /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : '';
      const e = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...more });
      (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body).dispatchEvent(e);
      return e;
    },
  };
}

/* ---------- 作りもののアカウント ---------- */

export interface FakeAccount {
  docs: Map<string, Record<string, unknown>>;
  /** 書いた文書の名前（書いた順）・読んだ数 */
  wrote: string[];
  reads: () => number;
  /** 電波を切る・つなぐ */
  offline: (off: boolean) => void;
  /** この名前の文書だけ書けない */
  deny: (name: string | null) => void;
  /** このあとの書き込み（read なら読み込みも）を、返事のないままにする（つながりかけの電波） */
  hang: (what?: 'write' | 'read') => void;
}
/** window.claude（ページの bridge.ts が渡す窓口）の代わり。docs は「data/users/{uid}/」を除いた名前 */
export function connectTo(uid: string, docs: Map<string, Record<string, unknown>> = new Map()): FakeAccount {
  const wrote: string[] = [];
  let off = false, denied: string | null = null, reads = 0, hung = false, mute = false;
  const reply = () => (hung ? new Promise<void>(() => {}) : Promise.resolve());
  const fail = () => Object.assign(new Error('unavailable'), { code: 'unavailable' });
  const doc = (path: string): AccountDoc => {
    const name = path.replace('data/users/' + uid + '/', '');
    if (name === path) throw new Error('ほかの人の文書: ' + path);
    const snap = () => {
      const d = docs.get(name), copy = d && (JSON.parse(JSON.stringify(d)) as unknown);
      return { exists: !!d, data: () => copy };
    };
    const put = (d: object) => {
      if (denied === name) throw Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
      wrote.push(name);
      docs.set(name, JSON.parse(JSON.stringify(d)) as Record<string, unknown>);
    };
    return {
      get: async () => {
        if (off) throw fail();
        reads++;
        if (mute) await reply();
        return snap();
      },
      set: async (d) => {
        if (off) throw fail();
        if (hung) await reply();
        put(d);
      },
      merge: async (fn) => {
        if (off) throw fail();
        const d = fn(snap());
        await reply();
        if (off) throw fail();
        put(d);
      },
    };
  };
  (window as { claude?: unknown }).claude = { use: async (n: string) => (n === 'db' ? { doc } : { id: async () => uid }) };
  return {
    docs, wrote, reads: () => reads,
    offline: (v) => {
      off = v;
    },
    deny: (n) => {
      denied = n;
    },
    hang: (what) => {
      hung = true;
      mute = what === 'read';
    },
  };
}
/** 待っている処理を終わらせる（ms 進める） */
export const wait = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
