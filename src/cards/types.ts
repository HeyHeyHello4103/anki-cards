/**
 * 単語帳の4ページ（英語・古文漢文・地理・一問一答）で共通の関数（src/cards/）の型。
 * ページごとの違いは PageDef だけに書く（docs/DESIGN.md「単語帳の共通の関数」）。
 */

import type { FixWindow } from '../lib/cardCore';

/** 評価：0＝できなかった、1＝あやしい、2＝できた */
export type Grade = 0 | 1 | 2;

/** 1枚のカード（または1つの意味）の学習の記録。項目の名前と意味は変えない（変えると前の記録が読めなくなる） */
export interface Rec {
  /** 次の復習の日（その日の朝4時。「できなかった」のあとは10分後の時刻） */
  due: number;
  /** 間隔（日）。0 は10分後 */
  iv: number;
  /** 易しさ */
  ef: number;
  /** 続けて覚えていた回数 */
  reps: number;
  /** 忘れた回数 */
  lapses: number;
  /** はじめて解いた時刻・最後に解いた時刻 */
  first?: number;
  last?: number;
  /** 最後の評価・はじめての評価 */
  g?: Grade;
  fg?: Grade;
  /** 意味ごとの記録がある印（last と同じ時刻） */
  ms?: number;
  /** 「定着済みにする」を押した記録の印 */
  fx?: 1;
  /** 今の予定を1回ならした印 */
  lv?: 1;
  [k: string]: unknown;
}

/** 記録のキー（ふつうはカードの id）→ 記録 */
export type Srs = Record<string, Rec>;

export interface Card {
  id: string;
  /** 区分 */
  sec?: string;
  /** 読みごとのカードを1枚にまとめたカード（漢文の重要語。まだ解いていない読みは、前の記録を引き継がず新しい答えとして出す） */
  mg?: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
}

export interface Deck {
  key: string;
  name: string;
  /** 種類の名前（英和・和英、単語・例文など） */
  label?: string;
  /** 親のデッキ（鉄壁 和英 → 鉄壁） */
  parent?: string;
  kind?: string;
  /** 上の列の名前（地理・一問一答） */
  group?: string;
  cards: Card[];
}

/** 意味（答え）が2つ以上のカードの、いま出している面の状態 */
export interface SenseCard {
  c: Card;
  /** 意味の文字 */
  ss: string[];
  /** 意味ごとの記録（まだなければ null） */
  recs: (Rec | null)[];
  /** 今回評価する意味か（まだ復習日ではない意味は評価しない） */
  open: boolean[];
  /** 意味ごとの次の復習の表示（✓・×・△のとき）。評価しない意味は null */
  nx: ([string, string, string] | null)[];
  /** 付けた印：✓（ok）・△（h）・×（x） */
  ok: Set<number>;
  h: Set<number>;
  x: Set<number>;
  /** いま選んでいる意味（ss.length なら「記録して次へ」） */
  cur: number;
}

/** カードの面。表は共通の関数（src/cards/face.ts の faceHTML）が同じ形に組む（docs/DESIGN.md「カードの表」） */
export interface Face {
  /** 上の行の左：出どころ（区分・番号など。文字のまま。空は飛ばして「　」でつなぐ）。デッキの名前は上のボタンにあるので入れない。重要度は PageDef.impOf から共通の関数が足す */
  where: string[];
  /** 問題（HTML） */
  front: string;
  /** 問いの1行（HTML。省くと出さない）。答えが2つ以上なら、共通の関数が最後に「（Nつ）」を付ける（ページは数を書かない） */
  ask?: string;
  /** 表で答えを求める数（省くと意味の数。英熟語の和訳表現は、表に出した例文の数） */
  n?: number;
  /** 答え（ふせておく。HTML） */
  ans: string[];
}

/** 一覧。cards＝出すカード（枚数の表示）、html＝行、how＝上の一言 */
export interface ListView {
  cards: Card[];
  html: string;
  how?: string;
}

/** まだ読み込んでいないデッキの場所を空けておくボタン */
export interface WaitingDeck {
  wait: string;
  /** 読み込めなかったか */
  bad: boolean;
}

/** 上のデッキの列。note は列の下の知らせ */
export interface DeckRow {
  label: string;
  items: (Deck | WaitingDeck)[];
  note?: string;
}

/** ページごとの違い。「省くと」と書いたものは、書かなければその動きになる */
export interface PageDef {
  /** 保存の名前の頭（"wabun-cards" など）。変えると記録が読めなくなる */
  app: string;
  /** アカウントの文書の名前の頭（"k330-" など。英語は空）。変えると記録が読めなくなる */
  docs: string;
  /** アカウントの記録を分ける文書の数。変えると記録が読めなくなる */
  shards: number;
  /** デッキの一覧（あとから読み込んだ分もここに入る） */
  decks: () => Deck[];

  /* ---- 記録 ---- */
  /** 記録のキー（省くとカードの id） */
  recKey?: (c: Card) => string;
  /** 意味（答え）の一覧。2つ以上なら1つずつ○×をつける（省くと c.ss） */
  senses?: (c: Card) => string[];
  /** 意味ごとの記録のキー（省くと「カードのキー~s番号」） */
  senseKey?: (c: Card, i: number) => string;
  /** 自分で解いた記録か（省くと、記録があれば） */
  checked?: (key: string, r: Rec) => boolean;
  /** まとめて付けた記録か（「今日の分」の解いた枚数に数えない。省くと、ない） */
  bulk?: (r: Rec) => boolean;
  /** 記録を読んだ・取り込んだ・デッキを読み込んだあとにかける処理。何度かけても同じになるもの。変えたら true（省くと、何もしない） */
  fixRecs?: () => boolean;
  /** 定着済みのカードとして復習した印（sd）を残すか（英語・古文漢文。前の「定着済み/日」の数え方に使っていた。今は使っていない） */
  solidMark?: boolean;

  /* ---- 間隔 ---- */
  /** 定着とみなす間隔（日。省くと 7） */
  solidIv?: (c: Card) => number;
  /** 定着済みのカードで「できた」のときの、いちばん短い間隔（日。省くと、なし） */
  keepIv?: (c: Card) => number;
  /** 「定着済みにする」のカードをもう一度出す期間（src/lib/cardCore.ts の fixDue） */
  fixWindows: readonly FixWindow[];
  /** 日ならしの組：同じ組のカードどうしで、期限の重ならない日に置く（省くと、ページの全部のカードで1組） */
  groupOf?: (c: Card) => string;
  groupDecks?: (group: string) => Deck[];
  /** 日ならしの組 → 今の予定を1回だけならす相手（この時刻より前に解いた記録） */
  levelAt: Record<string, number>;
  /** 1回ならすときの、カード → 記録のキーの一覧（省くと、カードのキー1つ）、キー → 分けて数える組（省くと、分けない） */
  levelKeys?: (c: Card) => string[];
  levelSplit?: (key: string) => string;

  /* ---- 1日の上限・今日の分 ---- */
  /** 上限の設定の名前（省くとデッキのキー） */
  limKey?: (dk: string) => string;
  /** 区分ではなく重要度で分けるデッキか（英熟語。区分の絞り込みは出さず、復習/日も重要度ごと。省くと、ない） */
  byImp?: (dk: string) => boolean;
  /** 期限の来たカードの並べ方（英単語。省くと、期限の古い順） */
  sortDue?: (dk: string, due: Card[]) => Card[];
  /** 勉強ホームの「今日やること」への知らせ方：each＝デッキごと、joined＝子のデッキは親にまとめる、none＝知らせない */
  report: 'each' | 'joined' | 'none';

  /* ---- 画面 ---- */
  /** 上の列・今日やることに出さないデッキか（省くと、ない） */
  hidden?: (d: Deck) => boolean;
  /** 上のデッキの列（省くと、デッキの group ごとに1列。子のデッキは親のすぐ後ろ） */
  rows?: () => DeckRow[];
  /** 子のデッキがあるときの、親のデッキの種類の名前（英和。省くと、親の label） */
  mainLabel?: string;
  /** 重要度（ないカードは空。省くと、どのカードにもない）と、その選べるもの（[値, 名前]） */
  impOf?: (c: Card) => string;
  imps?: readonly (readonly [string, string])[];
  /** カードがまだ1枚もないデッキの知らせに足す文（省くと、なし） */
  emptyNote?: string;
  /** 形式の行（穴埋めのあるデッキだけ。ほかは null。省くと、ない） */
  form?: (dk: string) => { cz: boolean; onPick: (cz: boolean) => void } | null;
  /** カードの面（出どころ・問題・問いの1行・答え）。上の行・重要度・答えの数は共通の関数が足す */
  face: (c: Card, sense: SenseCard | null) => Face;
  /** 意味ごとの行の見出し（省くと「答え」）と、i 番目の意味の HTML（省くと意味の文字） */
  senseLabel?: (c: Card) => string;
  senseText?: (sense: SenseCard, i: number) => string;
  /** 「×にした〇〇だけ早めにもう一度出ます」の〇〇（省くと「答え」） */
  partName?: (c: Card) => string;
  /** 答えを出した・隠したとき（地図の差しかえなど。省くと、何もしない） */
  onFlip?: (open: boolean) => void;
  /** 一覧（検索の文字は state.listQ） */
  list: () => ListView;
  /** 一覧の検索欄の薄い文字（省くと、ページの HTML のまま） */
  searchHint?: (dk: string) => string;

  /* ---- アカウント ---- */
  /** 前の版の、1つにまとまった記録の文書（英語だけ。読むだけで、もう書き込まない） */
  legacyDoc?: string;
  /** アカウントの記録を読んだあと（前のアーティファクト版の記録の取り込みなど）。at は、その人の文書を開く関数 */
  onAccount?: (at: (name: string) => AccountDoc) => void;
}

/** アカウントの文書（ページの bridge.ts が渡す。src/lib/bridgeCommon.ts） */
export interface AccountSnap {
  exists: boolean;
  data: () => unknown;
}
export interface AccountDoc {
  get: () => Promise<AccountSnap>;
  set: (d: object) => Promise<void>;
  /** 読む・書くを1つにまとめる（別の端末が同時に書いても消えない） */
  merge: (fn: (snap: AccountSnap) => object) => Promise<void>;
}
