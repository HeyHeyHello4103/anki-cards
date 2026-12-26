import './cardLimits.css';
import { ALL, NEW_DEFAULT, NOLIM, choiceButton, choiceLabel, fromOld, inPick, isLim, makeStore, newOf, nowHtml, openChoice, openLimits, pickReviews, pickText, readDeck, readDoc, readNum, revTotal } from './cardLimits';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）の index.html から、bridge.ts より前に読む。
 * ページの本体（<script id="app">。ふつうの script）が「上限設定」と区分を選ぶ1行（src/lib/cardLimits.ts）を window.CardLimits から使えるようにする。
 * 各ページの bridge.ts は手でマージするファイルなので、別のファイルにしている（src/lib/pageNameApply.ts と同じ）。
 */
const api = { NOLIM, NEW_DEFAULT, ALL, isLim, readNum, newOf, revTotal, fromOld, pickReviews, nowHtml, readDeck, readDoc, makeStore, openLimits, choiceLabel, choiceButton, openChoice, inPick, pickText };

declare global {
  interface Window {
    CardLimits?: typeof api;
  }
}

window.CardLimits = api;
