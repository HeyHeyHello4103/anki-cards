import type { Undone } from '../lib/cardCore';
import type { Card, Deck, DeckRow, PageDef, SenseCard, Srs } from './types';

/**
 * 開いているページの状態。1つのページに1組だけで、src/cards/ のどの関数もここを見る。
 */

const never = () => false;
const DEFAULTS = {
  recKey: (c: Card) => c.id,
  senses: (c: Card): string[] => (Array.isArray(c.ss) ? c.ss : []),
  checked: () => true,
  bulk: never,
  fixRecs: never,
  solidMark: false,
  solidIv: () => 7,
  keepIv: () => 0,
  groupOf: () => '',
  levelSplit: () => '',
  limKey: (dk: string) => dk,
  byImp: never,
  sortDue: (_dk: string, due: Card[]) => due,
  hidden: never,
  mainLabel: '',
  impOf: () => '',
  imps: [] as readonly (readonly [string, string])[],
  emptyNote: '',
  form: () => null,
  senseLabel: () => '答え',
  partName: () => '答え',
  onFlip: () => {},
} satisfies Partial<PageDef>;

/** 省いたところを埋めたページの違い */
export type Page = PageDef & Required<Pick<PageDef, keyof typeof DEFAULTS>> & Required<Pick<PageDef, 'senseKey' | 'dueOf' | 'groupDecks' | 'levelKeys' | 'rows'>>;

export let page: Page;

/** 上の列：デッキの group ごと。子のデッキ（地理プリントの「地図から答える」など）も、親のすぐ後ろに1つのボタンとして並べる（本人の希望・2026-12-28） */
function rowsByGroup(): DeckRow[] {
  const tops = decks().filter((d) => !d.parent && !page.hidden(d));
  return [...new Set(tops.map((d) => d.group ?? ''))].map((label) => ({
    label,
    items: tops.filter((d) => (d.group ?? '') === label).flatMap((d) => [d, ...decks().filter((x) => x.parent === d.key)]),
  }));
}

/** ページの違いを決める（openPage から呼ぶ） */
export function definePage(def: PageDef): void {
  const p = { ...DEFAULTS, ...def };
  page = {
    ...p,
    senseKey: def.senseKey ?? ((c, i) => p.recKey(c) + '~s' + i),
    dueOf: def.dueOf ?? ((r) => r.due),
    groupDecks: def.groupDecks ?? (() => def.decks()),
    levelKeys: def.levelKeys ?? ((c) => [p.recKey(c)]),
    rows: def.rows ?? rowsByGroup,
  };
}

/** 学習の記録（この端末の控えとアカウントを合わせたもの）と、1つ戻るで取り消した記録の覚え。中身だけを書きかえ、入れものは変えない */
export const SRS: Srs = {};
export const UNDONE: Undone = {};

export type Mode = 'due' | 'all' | 'list';

export const state = {
  /** 選んでいるデッキ（まだ読み込んでいなければ空） */
  deckKey: '',
  /** 今日の復習・全カード・一覧 */
  mode: 'due' as Mode,
  /** 今日の分のカードの id の並び、いま何番目か、それを作った学習日 */
  queue: [] as string[],
  qpos: 0,
  queueDay: '',
  /** 全カードで、いま何番目か */
  allPos: 0,
  /** 答えを出しているか */
  flipped: false,
  /** 出しているカードが、意味が2つ以上のカードなら、その状態 */
  sense: null as SenseCard | null,
  /** 記録がそろったか（記録のない端末では、アカウントの記録が届くまでカードを出さない） */
  ready: false,
  /** 一覧：答えを隠しているか・検索の文字 */
  listHide: false,
  listQ: '',
};

/** 絞り込み（デッキのキー → 選んだ値。空＝すべて）：区分・重要度・定着度 */
export const SEC: Record<string, string[]> = {};
export const IMP: Record<string, string[]> = {};
export const STA: Record<string, string[]> = {};

export const decks = (): Deck[] => page.decks();
