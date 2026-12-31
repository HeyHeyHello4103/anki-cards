// 共通の部品（ボタン・チップ・切り替え・窓など。src/lib/parts.css。勉強ホーム・過去問演習と同じ）。このファイルは4ページでいちばん先に読むので、
// ページの CSS（cardLimits.css・deckSlide.css・index.html の style）が同じ強さで上書きできるように、いちばん先に読む
import '../lib/parts.css';
import '../lib/cardLimits.css';
import '../lib/deckSlide.css';
import './face.css';
import * as core from '../lib/cardCore';
import * as limits from '../lib/cardLimits';
import { connect, decksLoaded, openPage, readLocal, writeLocal } from './app';
import { openMigration } from './backup';
import { curCards, curDeck, deckOf, dueOf, kindOf, recOf, statusOf } from './decks';
import { hasUnsent, inheritOld, keepLocal, mergeCards, saveAll, sendAll } from './records';
import { answer, findCards, groupBy, listBySec, listRow, refresh, row, searchText } from './screen';
import { SEC, SRS, state } from './state';
import { mark, plain, splitSenses } from './text';

/**
 * 単語帳の4ページ（英語・古文漢文・地理・一問一答）の index.html から、bridge.ts より前に読む。
 * ページの本体（<script id="app">。ふつうの script）は、window.Cards から共通の関数を使う（docs/DESIGN.md「単語帳の共通の関数」）。
 * ページは openPage に違い（PageDef）を渡し、デッキを読み込んだら decksLoaded、最後に connect を呼ぶ。
 */
const api = {
  openPage, decksLoaded, connect,
  /** 記録（キー → 記録）・画面の状態・区分の絞り込み */
  SRS, state, SEC,
  deckOf, curDeck, curCards, kindOf, recOf, dueOf, statusOf,
  saveAll, keepLocal, mergeCards, sendAll, hasUnsent, inheritOld, openMigration, refresh,
  row, answer, mark, plain, splitSenses,
  findCards, searchText, groupBy, listBySec, listRow,
  readLocal, writeLocal,
  /** 日付・記録の小さな処理（src/lib/cardCore.ts）、上限と区分の選び方（src/lib/cardLimits.ts） */
  core, limits,
};

declare global {
  interface Window {
    Cards?: typeof api;
  }
}

window.Cards = api;
