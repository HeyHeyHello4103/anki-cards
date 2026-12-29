import { EMPTY_DAY, type DayList } from './logic';
import { applyPatch, diffDay, type DayPatch } from './patch';
import { watchDay, writeDay } from './store';

/**
 * 「今日やること」の1日分を開いて、変えた所だけを保存する（docs/TODAY.md）。
 *
 * - 変えた所（src/today/patch.ts）は、まずこの端末の控え（localStorage の today-wait:{uid}:{学習日}）に置き、画面にはすぐ出す。
 *   保存先には、今の中身を読んでから足す（読むのと書くのを1つにする）。送れたら控えを消す。
 * - 電波がないときは控えに残り、つながったら送る。画面を閉じても、次に開いたときに送る（前の日の分も）。
 * - sure は、その日の文書を保存先から読めたか。読めるまでは、行の写し（snap）を自動で書かない（空の写しで上書きしないため）
 */

type Wait = { id: string; p: DayPatch };

const PREFIX = 'today-wait:';
export const waitKey = (uid: string, day: string) => PREFIX + uid + ':' + day;

function readWait(key: string): Wait[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]') as unknown;
    return Array.isArray(v) ? v.filter((w): w is Wait => !!w && typeof w === 'object' && typeof (w as Wait).id === 'string' && !!(w as Wait).p) : [];
  } catch {
    return [];
  }
}
/** ほかのタブが足した分を消さないように、読んでから足し引きする */
function putWait(key: string, add: Wait[], drop: string[]) {
  try {
    const next = [...readWait(key).filter((w) => !drop.includes(w.id) && !add.some((a) => a.id === w.id)), ...add];
    if (next.length) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
  } catch {
    // 端末に置けなくても、開いているあいだは覚えている
  }
}

const isOffline = (e: unknown) =>
  /offline|unavailable|network|failed to fetch|timeout|deadline/.test((String((e as { code?: unknown } | null)?.code ?? '') + ' ' + String((e as Error | null)?.message ?? '')).toLowerCase());

const send = (uid: string, day: string, ws: Wait[]) =>
  Promise.race([
    writeDay(uid, day, (d) => ws.reduce((x, w) => applyPatch(x, w.p), d)),
    new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 30_000)),
  ]);

/** 前の日などに送れずに残った分を送る */
function sendLeft(uid: string, today: string) {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? '';
      if (k.startsWith(PREFIX + uid + ':') && k !== waitKey(uid, today)) keys.push(k);
    }
  } catch {
    return;
  }
  for (const k of keys) {
    const ws = readWait(k);
    if (ws.length) void send(uid, k.slice((PREFIX + uid + ':').length), ws).then(() => putWait(k, [], ws.map((w) => w.id)), () => {});
  }
}

export type DayBox = {
  /** before から after への変えた所を保存する */
  save: (before: DayList, after: DayList) => void;
  close: () => void;
};

const RETRY_MS = [5_000, 15_000, 30_000, 60_000];

export function openDay(
  uid: string,
  day: string,
  on: { list: (d: DayList, sure: boolean) => void; readError: (e: unknown) => void; saveError: (e: unknown) => void; saved: () => void },
): DayBox {
  const key = waitKey(uid, day);
  let queue = readWait(key);
  let server: DayList = EMPTY_DAY;
  let sure = false;
  let seen = 0;
  let busy = false;
  let fails = 0;
  let timer = 0;
  let closed = false;

  const emit = () => {
    if (!closed) on.list(queue.reduce((d, w) => applyPatch(d, w.p), server), sure);
  };
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = 0;
    if (busy || !queue.length) return;
    busy = true;
    const sent = queue;
    const at = seen;
    try {
      const d = await send(uid, day, sent);
      const ids = sent.map((w) => w.id);
      queue = queue.filter((w) => !ids.includes(w.id));
      putWait(key, [], ids);
      // 送っている間に保存先の知らせが来ていれば、そちらのほうが新しい
      if (seen === at) server = d;
      fails = 0;
      if (!closed) on.saved();
      emit();
    } catch (e) {
      fails++;
      if (!closed && !isOffline(e)) on.saveError(e);
    }
    busy = false;
    if (queue.length && !closed) {
      if (fails) timer = window.setTimeout(() => void flush(), RETRY_MS[Math.min(fails, RETRY_MS.length) - 1]);
      else void flush();
    }
  };
  const online = () => void flush();
  window.addEventListener('online', online);

  if (queue.length) emit();
  const off = watchDay(
    uid,
    day,
    (d, fromServer) => {
      seen++;
      server = d;
      sure ||= fromServer;
      emit();
    },
    (e) => !closed && on.readError(e),
  );
  sendLeft(uid, day);
  void flush();

  return {
    save(before, after) {
      const p = diffDay(before, after);
      if (!p) return;
      const w = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), p };
      if (Object.keys(p).every((k) => k === 'snap')) {
        // 行の写しは開いた端末が毎回作り直すので、控えには残さず、最新の1つだけ送る
        queue = [...queue.filter((x) => !Object.keys(x.p).every((k) => k === 'snap')), w];
      } else {
        queue = [...queue, w];
        putWait(key, [w], []);
      }
      emit();
      void flush();
    },
    close() {
      closed = true;
      off();
      window.removeEventListener('online', online);
      if (timer) clearTimeout(timer);
    },
  };
}
