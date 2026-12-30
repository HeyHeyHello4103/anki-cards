import { inPick } from '../lib/cardLimits';
import { ivLen, startOfDay } from '../lib/cardCore';
import { IMP, SEC, SRS, STA, decks, page, state } from './state';
import type { Card, Deck, Rec } from './types';

/** デッキ・カードと、その記録の見方 */

/* ---------- デッキ ---------- */

export const deckOf = (dk: string): Deck | undefined => decks().find((d) => d.key === dk);
/** いま選んでいるデッキ（まだ読み込んでいなければ undefined） */
export const curDeck = (): Deck | undefined => deckOf(state.deckKey);
export const kindOf = (dk: string): string | undefined => deckOf(dk)?.kind;
export const cardsOf = (dk: string): Card[] => deckOf(dk)?.cards ?? [];

/** 窓の題名・上の列のボタン・勉強ホームの「今日やること」に出すデッキの名前（「鉄壁 和英」など。子のデッキがなければデッキの名前だけ） */
export function deckTitle(dk: string): string {
  const d = deckOf(dk);
  if (!d) return '';
  const top = (d.parent && deckOf(d.parent)) || d;
  const kind = (d === top && page.mainLabel) || d.label || d.name;
  return decks().some((x) => x.parent === top.key) && kind !== top.name ? top.name + ' ' + kind : d.name;
}

/* ---------- カードの記録 ---------- */

export const recOf = (c: Card): Rec | undefined => SRS[page.recKey(c)];
/** 復習の日（記録がなければ 0） */
export const dueOf = (r: Rec | null | undefined): number => r?.due ?? 0;
export const dueAt = (c: Card): number => dueOf(recOf(c));

export type Stage = 'solid' | 'learn' | 'none';
export const STAGES: readonly (readonly [Stage, string])[] = [['solid', '定着済み'], ['learn', '学習中'], ['none', '未学習']];
export const STAGE_NAME = Object.fromEntries(STAGES) as Record<string, string>;

/** 定着度：まだ自分で解いていない＝未学習、間隔が定着の日数以上＝定着済み、ほかは学習中 */
export function stageOf(c: Card): Stage {
  const r = recOf(c);
  if (!r || !page.checked(page.recKey(c), r)) return 'none';
  return r.iv >= page.solidIv(c) ? 'solid' : 'learn';
}

/** 一覧の行に出す、記録のようす */
export function statusOf(c: Card, now: number): string {
  const r = recOf(c);
  return !r ? '未学習' : dueOf(r) <= now ? '復習の時期' : '間隔 ' + ivLen(r.iv);
}

/* ---------- 絞り込み ---------- */

/** 選んでいる区分（空＝すべて）。区分ではなく重要度で分けるデッキ（page.byImp）では、いつもすべて */
export const secsOf = (dk: string): string[] => (page.byImp(dk) ? [] : (SEC[dk] ?? []));
/** 区分で絞ったカード（重要度の枚数は、この中で数える） */
export const secPool = (dk: string): Card[] => cardsOf(dk).filter((c) => inPick(secsOf(dk), c.sec));
/** 区分・重要度で絞ったカード（定着度の枚数は、この中で数える） */
export const impPool = (dk: string): Card[] => secPool(dk).filter((c) => inPick(IMP[dk], page.impOf(c)));
/** 区分・重要度・定着度で絞ったカード */
export const pool = (dk: string): Card[] => impPool(dk).filter((c) => inPick(STA[dk], stageOf(c)));
/** 絞り込んだ、いまのデッキのカード */
export const curCards = (): Card[] => pool(state.deckKey);

/* ---------- 進み具合 ---------- */

export interface Progress {
  total: number;
  seen: number;
  solid: number;
  learn: number;
  none: number;
  doneToday: number;
  /** 解いたカード・定着済みの割合（%） */
  pct: number;
  solidPct: number;
}

/** 進み具合。rest（今日の分に残っているカードの id）は、解き直しを待っているので「今日解いた」に数えない */
export function progressOf(cs: readonly Card[], rest?: ReadonlySet<string>): Progress {
  const today = startOfDay(Date.now());
  const n = { solid: 0, learn: 0, none: 0 };
  let doneToday = 0;
  for (const c of cs) {
    const stage = stageOf(c), r = recOf(c);
    n[stage]++;
    if (stage !== 'none' && r && (r.last ?? 0) >= today && !page.bulk(r) && !rest?.has(c.id)) doneToday++;
  }
  const total = cs.length, seen = n.solid + n.learn;
  const pct = (x: number) => (total ? Math.round((x / total) * 100) : 0);
  return { total, seen, ...n, doneToday, pct: pct(seen), solidPct: pct(n.solid) };
}
