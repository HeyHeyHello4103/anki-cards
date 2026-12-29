import { startOfDay } from '../lib/cardCore';
import { ALL, fromOld, makeStore, newOf, openLimits, type LimDeck, type LimStore } from '../lib/cardLimits';
import { cardsOf, deckOf, deckTitle, recOf } from './decks';
import { page, state } from './state';
import type { Card, Deck } from './types';

/**
 * 1日の上限（「上限設定」の窓。src/lib/cardLimits.ts・docs/DESIGN.md。本人の希望・2026-12-21）。
 * 新規/日はデッキ全体で1つ（初期 10。本の順に出す）、復習/日は区分ごと（区分が1つのデッキは1つ。空欄＝上限なし）。英熟語は区分ではなく重要度ごと（page.byImp）。
 * 数えるのはデッキ全体の今日の枚数（絞って解いても合わせて数える）。
 */

/** 設定の保存（アカウント。ログインしていなければこの端末） */
export let limits: LimStore;
/** 前の版の「新規/日」「復習/日」「上限に数える区分」の欄の値（この端末だけ。2026-12-17〜12-21） */
let old: { n: Record<string, unknown>; r: Record<string, unknown>; out: Record<string, unknown> };
let slot: () => string;

/** 端末の控えを開く。slotOf は、だれの控えか（はじめの人は ""。src/lib/cardAccount.ts） */
export function openLimitStore(slotOf: () => string, read: (key: string) => Record<string, unknown>): void {
  slot = slotOf;
  limits = makeStore(limitsKey());
  old = { n: read(page.app + '-newper'), r: read(page.app + '-revper'), out: read(page.app + '-revsec') };
}
export const limitsKey = (): string => page.app + '-limits' + slot();

/* ---------- 復習/日を分ける名前 ---------- */

const names = new WeakMap<Deck, { n: number; secs: string[] }>();   // カードの数が変わったときだけ数え直す
/** 復習/日を分ける区分（英熟語は重要度）。2つ以上なければ空（デッキで1つの上限） */
export function limSecs(dk: string): string[] {
  const d = deckOf(dk);
  if (!d) return [];
  let e = names.get(d);
  if (!e || e.n !== d.cards.length) {
    const secs = page.byImp(dk)
      ? page.imps.map(([v]) => v).filter((v) => d.cards.some((c) => page.impOf(c) === v))
      : [...new Set(d.cards.map((c) => c.sec ?? '').filter(Boolean))];
    e = { n: d.cards.length, secs: secs.length > 1 ? secs : [] };
    names.set(d, e);
  }
  return e.secs;
}
/** カードを、どの復習/日に数えるか */
export function limOf(dk: string): (c: Card) => string {
  if (!limSecs(dk).length) return () => ALL;
  return page.byImp(dk) ? page.impOf : (c) => c.sec ?? '';
}

/* ---------- 今の設定 ---------- */

/** 前の版の欄の値。端末の控えの持ち主の分なので、ほかの人には使わない */
function legacy(dk: string): LimDeck | null {
  const k = page.limKey(dk);
  return slot() ? null : fromOld({ n: old.n[k], r: old.r[k], out: old.out[k], secs: limSecs(dk) });
}
/** デッキの設定 */
export function limDeck(dk: string): LimDeck {
  const d = limits.get(page.limKey(dk), () => legacy(dk));
  // 英熟語の復習/日は 2026-12-28 まで1つだった。その数字が残っていたら、重要度に同じくらいずつ分ける
  if (page.byImp(dk) && d.r && ALL in d.r) return fromOld({ n: d.n, r: d.r[ALL], secs: limSecs(dk) }) ?? {};
  return d;
}

/* ---------- 今日の枚数（デッキ全体） ---------- */

/** 今日はじめて解いた枚数 */
export function newToday(dk: string): number {
  const today = startOfDay(Date.now());
  return cardsOf(dk).filter((c) => (recOf(c)?.first ?? 0) >= today).length;
}
/** 今日復習した枚数（今日より前に解き始めたカードを、今日解いた枚数） */
export function revToday(dk: string): number {
  const today = startOfDay(Date.now());
  return cardsOf(dk).filter((c) => {
    const r = recOf(c);
    return r && (r.last ?? 0) >= today && (r.first ?? 0) < today;
  }).length;
}
/** 今日、まだ出せる新規の枚数 */
export const newRoom = (dk: string): number => Math.max(0, newOf(limDeck(dk)) - newToday(dk));

/** 「上限設定」の窓を開く。保存したら onSave */
export function editLimits(onSave: () => void): void {
  const dk = state.deckKey, byImp = page.byImp(dk);
  if (!deckOf(dk)) return;
  openLimits({
    title: deckTitle(dk),
    secs: limSecs(dk).map((key) => (byImp ? { key, label: '重要度' + key } : { key })),
    value: limDeck(dk),
    account: limits.account(),
    newHint: byImp ? '重要度の順に出す' : undefined,
    onSave: (v) => {
      limits.set(page.limKey(dk), v).catch(() => {});   // 送れなければ、つながったときに送る（makeStore）
      onSave();
    },
  });
}
