import { dayKey } from '../lib/cardCore';
import { deckTitle, recOf } from './decks';
import { decks, page } from './state';
import { leftIds } from './today';
import type { AccountDoc, Deck } from './types';

/** 勉強ホームの「今日やること」に、今日の復習の残りを知らせる（docs/TODAY.md。本人の希望・2026-12-10） */

interface Left {
  /** 項目の名前・残りの枚数・最後に解いた時刻 */
  n: string;
  left: number;
  last: number;
}
interface Report {
  day: string;
  decks: Record<string, Left>;
  at: number;
}

const WAIT_MS = 3_000, EVERY_MS = 60_000;
let ref: AccountDoc | null = null;
let sent: Report | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** 知らせる項目：デッキごと（英和と和英、単語と例文などは別々）。page.report が joined なら、子のデッキは親にまとめる */
export function leftByDeck(): Record<string, Left> {
  const out: Record<string, Left> = {};
  const put = (key: string, n: string, ds: Deck[]) => {
    const last = Math.max(0, ...ds.map((d) => d.cards.reduce((t, c) => Math.max(t, recOf(c)?.last ?? 0), 0)));
    out[key] = { n, left: ds.reduce((s, d) => s + leftIds(d.key, true).length, 0), last };
  };
  for (const top of decks().filter((d) => !d.parent && !page.hidden(d))) {
    const family = [top, ...decks().filter((d) => d.parent === top.key)];
    if (page.report === 'joined') put(top.key, top.name, family);
    else family.forEach((d) => put(d.key, deckTitle(d.key), [d]));
  }
  return out;
}

/** 終わったデッキの組（残りが0になったデッキ・増えたデッキがあれば変わる） */
const doneSet = (r: Report): string => Object.keys(r.decks).sort().map((k) => k + ':' + (r.decks[k].left === 0)).join();

/** 変わっていれば書く（書き終わるまで待てる）。前に書いてから1分は待つ（デッキが終わったとき・日が変わったとき・force のときはすぐ） */
export async function report(force = false): Promise<void> {
  clearTimeout(timer);
  if (!ref) return;
  const now = Date.now(), prev = sent, next: Report = { day: dayKey(now), decks: leftByDeck(), at: now };
  const sameDay = prev?.day === next.day;
  if (prev && sameDay && JSON.stringify(prev.decks) === JSON.stringify(next.decks)) return;
  if (prev && sameDay && !force && doneSet(prev) === doneSet(next) && now - prev.at < EVERY_MS) {
    timer = setTimeout(() => void report(), EVERY_MS - (now - prev.at));
    return;
  }
  sent = next;
  await ref.set({ ...next }).catch(() => {
    sent = prev;   // 書けなければ、次の機会にもう一度
  });
}
/** report(true) で書くものがあるか（「ホームへ戻る」で、送るのを待つかどうか。src/cards/input.ts） */
export function reportDue(): boolean {
  if (!ref) return false;
  const prev = sent;
  return !(prev && prev.day === dayKey(Date.now()) && JSON.stringify(prev.decks) === JSON.stringify(leftByDeck()));
}
/** 少し待ってから知らせる（続けて解いているあいだは待つ） */
export function reportSoon(): void {
  if (!ref) return;
  clearTimeout(timer);
  timer = setTimeout(() => void report(), WAIT_MS);
}
/** 知らせる先（アカウントの today）をつなぐ */
export function openReport(doc: AccountDoc): void {
  if (page.report === 'none') return;
  ref = doc;
  reportSoon();
}
