import { connect } from './account';
import { wireBackup } from './backup';
import { curDeck } from './decks';
import { wire } from './input';
import { openLimitStore } from './limits';
import { fixRecs, loadRecords, recordSlot, saveAll } from './records';
import { drawDecks, drawFailed, render } from './screen';
import { decks, definePage, page, state } from './state';
import { buildQueue } from './today';
import type { PageDef } from './types';
import { loadView, restoreView } from './view';

/** ページの始まり */

/** 端末に覚えた値（JSON のオブジェクト）を読む。なければ空 */
export function readLocal<T>(key: string): Record<string, T> {
  try {
    const o: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return o && typeof o === 'object' ? (o as Record<string, T>) : {};
  } catch {
    return {};
  }
}
/** 端末に覚える。書けなくても、この回は使える */
export function writeLocal(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // 端末の保存がいっぱい
  }
}

/** ページの違いを受け取り、この端末の記録を読む。ページの本体で、いちばん先に呼ぶ */
export function openPage(def: PageDef): void {
  definePage(def);
  loadRecords();
  openLimitStore(recordSlot, readLocal);
  loadView();
  wire();
  wireBackup();
}

/**
 * デッキを読み込んだあとに呼ぶ（何回かに分けて読み込むページは、そのたびに）。記録を合わせて、画面を作り直す。1つも読み込めなければ、そう知らせる。
 * 開き直す前のデッキがあれば、その画面に戻す。答えを出しているとき・一覧を見ているとき・今日の復習を解いている途中なら、今の画面のまま
 */
export function decksLoaded(): void {
  if (!decks().length) {
    drawFailed();
    return;
  }
  if (fixRecs()) saveAll();
  if (restoreView()) return;
  if (!curDeck()) state.deckKey = (decks().find((d) => d.cards.length > 0 && !page.hidden(d)) ?? decks()[0]).key;
  if (state.flipped || state.mode === 'list') {
    drawDecks();
    return;
  }
  if (state.qpos === 0) buildQueue();
  render();
}

export { connect };
