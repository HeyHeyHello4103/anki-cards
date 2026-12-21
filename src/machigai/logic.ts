import { ALL, newOf, pickReviews, readDeck, type LimDeck } from '../lib/cardLimits';
import { studyDayStart } from '../lib/dates';
import { makeScheduler, previewNext, type Grade } from '../lib/scheduler';
import type { SavedState } from '../lib/types';

/**
 * まちがいカード（#/machigai。docs/MACHIGAI.md）の形と計算。
 *
 * 流れ：共通テスト過去問演習で×を付けた「判断の根拠」の「カードにする」を押す
 *   → 依頼が card_req（だれでも読める置き場）と本人の users/{uid}/mcard/main の reqs に入る
 *   → 毎朝 AI が下書きを作り、public/machigai/drafts.json.bin（問題データの鍵で暗号化）に入れて公開する
 *   → このページで下書きを見比べて「追加」（直してから追加もできる）か「使わない」
 *   → 追加したカードは cards に入り、暗記カードと同じ間隔反復で出る。「変」を押すと直した下書きを頼める
 */

/** 根拠の出どころ（共通テスト過去問演習の設問と、根拠の番号） */
export interface Src {
  qid: string;
  g: number;
  ref: string;
  /** 依頼したときの根拠の文 */
  t: string;
  /** 過去問演習でその問を開く URL の # 以降（q-<設問id> か b-<回>-<大問>） */
  h?: string;
}

export interface Req extends Src {
  kind: 'new' | 'bad';
  at: number;
  /** wait：下書き待ち・確かめ待ち、done：済み、drop：使わない・取り消した */
  st: 'wait' | 'done' | 'drop';
  /** kind が bad のとき、直すカード */
  card?: string;
  /** kind が bad のとき、変だと思った理由 */
  why?: string;
  /** 下書きのうち、追加・使わないを決めたもの（番号 → 'add' | 'no'） */
  pick?: Record<string, 'add' | 'no'>;
}

export interface Card {
  q: string;
  a: string;
  /** 補足（裏に小さく出す） */
  n?: string;
  src: Src;
  at: number;
  s?: SavedState;
  /** 「変」の印（直した下書きを頼んでいる） */
  bad?: { why: string; at: number; req: string };
}

export interface MDoc {
  reqs: Record<string, Req>;
  cards: Record<string, Card>;
  /** 上限設定（新規/日・復習/日。src/lib/cardLimits.ts。区分はないので復習/日は ALL の1つ） */
  lim?: LimDeck;
}

export interface DraftCard {
  q: string;
  a: string;
  n?: string;
}

export interface Draft {
  /** 作った日（YYYY-MM-DD） */
  at: string;
  /** カードにしたもの。カードにしない（できない）ときは空で、why に理由 */
  cards: DraftCard[];
  why?: string;
  /** 作るときに確かめたこと（答えが1つに決まるか・元の解説と食い違わないか など） */
  chk?: string;
  /** 元の問題の要点・正解など、見比べるための材料 */
  p?: string;
}

export interface Drafts {
  v: 1;
  at: string;
  drafts: Record<string, Draft>;
}

export const EMPTY: MDoc = { reqs: {}, cards: {} };

/** 下書きの欄に出す依頼（新しい順） */
export function waiting(d: MDoc): [string, Req][] {
  return Object.entries(d.reqs)
    .filter(([, r]) => r.st === 'wait')
    .sort((a, b) => b[1].at - a[1].at);
}

/** 依頼のうち、下書きが届いているもの */
export function readyCount(d: MDoc, dr: Drafts | null): number {
  if (!dr) return 0;
  return waiting(d).filter(([id]) => dr.drafts[id]).length;
}

/** カードのうち、今日出すかを決めるのに使うところ（勉強ホームの「今日やること」も同じ数え方。src/today/logic.ts の machigaiRow） */
type LimCard = { bad?: unknown; at?: number; s?: { due: number; lr: number | null; fr?: number; l?: number } };

/**
 * 今日出すカード（期限が来た復習と、新規）。期限の早い順（新規は追加した時刻）。
 * 上限設定（暗記カードのページと同じ決め方。src/lib/cardLimits.ts）：新規/日（初期 10。追加した順）と復習/日（空欄＝上限なし）。
 * 数えるのは今日（午前4時から。間隔の計算と同じ区切り）にはじめて解いた枚数と、今日より前に解き始めたカードを今日解いた枚数。
 * 「変」の印のものは出さない。held は復習/日で翌日以降に回した枚数、newLeft は新規/日で明日以降に回した未学習の枚数
 */
export function todayCards<C extends LimCard>(cards: Record<string, C>, lim: LimDeck | undefined, now: number) {
  const today = studyDayStart(now);
  const live = Object.entries(cards).filter(([, c]) => !c.bad);
  const rec = ([, c]: [string, C]) => (c.s ? { last: c.s.lr ?? 0, first: c.s.fr ?? 0, lapses: c.s.l ?? 0 } : undefined);
  const due = live.filter(([, c]) => c.s && c.s.due <= now);
  const pk = pickReviews({ due, all: live, rec, dueAt: ([, c]) => c.s?.due ?? 0, sec: () => ALL, r: lim?.r, today });
  const newDone = live.filter(([, c]) => c.s && (c.s.fr ?? 0) >= today).length;
  const revDone = live.filter(([, c]) => c.s && (c.s.lr ?? 0) >= today && (c.s.fr ?? 0) < today).length;
  const unseen = live.filter(([, c]) => !c.s).sort((a, b) => (a[1].at ?? 0) - (b[1].at ?? 0));
  const fresh = unseen.slice(0, Math.max(0, newOf(lim) - newDone));
  const list = due
    .filter((e) => pk.keep.has(e))
    .concat(fresh)
    .sort((a, b) => (a[1].s?.due ?? a[1].at ?? 0) - (b[1].s?.due ?? b[1].at ?? 0));
  return { list, held: pk.held, newLeft: unseen.length - fresh.length, newDone, revDone };
}

/** 今出すカード（todayCards の list） */
export function dueCards(d: MDoc, now: number): [string, Card][] {
  return todayCards(d.cards, d.lim, now).list;
}

export function nextState(c: Card, g: Grade, now: number, examDate: string | null): SavedState {
  return previewNext(makeScheduler(examDate, now), c.s, now)[g];
}

/** 依頼の下書きをすべて決め終えたか */
export function allPicked(r: Req, dft: Draft): boolean {
  return dft.cards.every((_, i) => r.pick?.[String(i)]);
}

/** 同じ設問・同じ根拠で、まだ済んでいない依頼があるか（同じものを二重に頼まない） */
export function hasOpenReq(d: MDoc, qid: string, g: number): boolean {
  return Object.values(d.reqs).some((r) => r.kind === 'new' && r.qid === qid && r.g === g && r.st === 'wait');
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** 保存した形を読む（足りないところは空に） */
export function readDoc(x: unknown): MDoc {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<MDoc>;
  const lim = readDeck(o.lim);
  return {
    reqs: o.reqs && typeof o.reqs === 'object' ? o.reqs : {},
    cards: o.cards && typeof o.cards === 'object' ? o.cards : {},
    ...(lim ? { lim } : {}),
  };
}
