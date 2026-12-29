import { viewLoad, viewSave } from '../lib/cardCore';
import { curCards, curDeck, deckOf } from './decks';
import { render } from './screen';
import { IMP, SEC, STA, page, state } from './state';
import { buildQueue } from './today';

/**
 * 開き直しても続きから（2026-12-25）。画面に戻ったときの新しい版の読み込み直しなどで、いつも最初のデッキの今日の復習に戻っていた。
 * デッキ・出し方・絞り込み・全カードの位置を、このタブの中だけ覚えて、同じ学習日のうちに開き直したら戻す。学習の記録には触らない。
 */

const FILTERS = { SEC, IMP, STA };
/** 開き直す前の画面（まだ戻していないもの） */
let waiting: Record<string, unknown> | null = null;
const key = (): string => page.app + '-view';

export function loadView(): void {
  waiting = viewLoad(key());
}
/** いまの画面を覚える（前の画面に戻す前・デッキを読み込む前は、覚え直さない） */
export function keepView(): void {
  if (waiting || !curDeck()) return;
  const { deckKey, mode, allPos } = state;
  viewSave(key(), { deckKey, mode, allPos, f: FILTERS });
}
/** 前の画面には、もう戻さない（開いてから画面を触ったとき） */
export function dropView(): void {
  waiting = null;
}

const isObj = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object';
const isPick = (o: unknown): o is string[] => Array.isArray(o) && o.every((v) => typeof v === 'string');

/** 覚えた画面に戻す（戻したら true）。まだ読み込んでいないデッキなら false で、デッキを読み込むたびに試す */
export function restoreView(): boolean {
  const v = waiting, d = v && typeof v.deckKey === 'string' ? deckOf(v.deckKey) : undefined;
  if (!v || !d) return false;
  waiting = null;
  if (page.hidden(d)) return false;   // 覚えたあとに隠したデッキには戻らない
  state.deckKey = d.key;
  if (v.mode === 'due' || v.mode === 'all' || v.mode === 'list') state.mode = v.mode;
  const f = isObj(v.f) ? v.f : {};
  for (const [name, picks] of Object.entries(FILTERS)) {
    const saved = f[name];
    if (isObj(saved)) for (const dk in saved) if (isPick(saved[dk])) picks[dk] = saved[dk] as string[];
  }
  const n = curCards().length, at = Number(v.allPos);
  state.allPos = n && Number.isInteger(at) && at > 0 ? at % n : 0;
  buildQueue();
  render();
  return true;
}
