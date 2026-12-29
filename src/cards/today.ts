import { DAY, dayKey, startOfDay } from '../lib/cardCore';
import { pickReviews } from '../lib/cardLimits';
import { cardsOf, curDeck, dueOf, pool, recOf } from './decks';
import { limDeck, limOf, newRoom } from './limits';
import { page, state } from './state';
import type { Card } from './types';

/** 今日の分（今日の復習に出すカード） */

const ids = (cs: readonly Card[]): string[] => cs.map((c) => c.id);

/**
 * デッキの今日の復習：期限の来たカード（上限の残りの分だけ）のあとに、新規（新規/日の残りの分だけ、本の順）。held は上限で明日以降に回した枚数。
 * whole なら、絞り込みにかかわらずデッキ全体（上の列の枚数・勉強ホームへの知らせ）
 */
export function dueInfo(dk: string, whole = false): { ids: string[]; held: number } {
  const cs = whole ? cardsOf(dk) : pool(dk), now = Date.now();
  const dueAt = (c: Card) => dueOf(recOf(c));
  const due = cs.filter((c) => recOf(c) && dueAt(c) <= now).sort((a, b) => dueAt(a) - dueAt(b));
  const { keep, held } = pickReviews({ due, all: cardsOf(dk), rec: recOf, dueAt, sec: limOf(dk), r: limDeck(dk).r, today: startOfDay(now) });
  const fresh = cs.filter((c) => !recOf(c)).slice(0, newRoom(dk));
  return { ids: ids(page.sortDue(dk, due.filter((c) => keep.has(c))).concat(fresh)), held };
}

/** 今日×をつけて、もう一度出るのを待っているカード（10分後）。開き直したときやデッキを切りかえたときも、今日の復習に入れる */
export function relearnIds(dk: string, whole = false): string[] {
  const now = Date.now(), end = startOfDay(now) + DAY;
  const dueAt = (c: Card) => recOf(c)?.due ?? 0;
  const waiting = (c: Card) => recOf(c)?.iv === 0 && dueAt(c) > now && dueAt(c) < end;
  return ids((whole ? cardsOf(dk) : pool(dk)).filter(waiting).sort((a, b) => dueAt(a) - dueAt(b)));
}

/** 今日の分に、まだ残っているカード。上の列の「今日」の枚数・勉強ホームへの知らせ・今日の復習の並びに使う */
export const leftIds = (dk: string, whole = false): string[] => [...dueInfo(dk, whole).ids, ...relearnIds(dk, whole)];

/** 今日の復習の並びを作り直す（はじめのカードから） */
export function buildQueue(): void {
  state.queue = curDeck() ? leftIds(state.deckKey) : [];
  state.qpos = 0;
  state.queueDay = dayKey(Date.now());
}

/** 並びを作った日から、日が変わったか（朝4時区切り。開いたまま日をまたいだとき） */
export const dayChanged = (): boolean => !!state.queueDay && state.queueDay !== dayKey(Date.now());

/** 今日の復習に、まだ残っているカード（今日の復習を出していないときは、作り直した場合の並び） */
export const restIds = (): string[] => (state.mode === 'due' ? state.queue.slice(state.qpos) : leftIds(state.deckKey));

/** いま出しているカード（なければ null） */
export function curCard(): Card | null {
  if (state.mode === 'due') return curDeck()?.cards.find((c) => c.id === state.queue[state.qpos]) ?? null;
  return pool(state.deckKey)[state.allPos] ?? null;
}
