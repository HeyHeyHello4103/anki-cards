// 共通の部品（ボタン・チップ・切り替えなど。src/lib/parts.css。勉強ホーム・過去問演習と同じ）。このファイルは4ページでいちばん先に読むので、ほかの部品の CSS より前に入る
import './parts.css';
import {
  DAY,
  SPREAD_MIN_IV,
  alignDues,
  canon,
  dayKey,
  esc,
  fixDue,
  fmtIv,
  goodIv,
  idHash,
  jstParts,
  jstTime,
  mdJa,
  mdOf,
  nextJa,
  moveRec,
  pickRec,
  pruneUndone,
  restoreRecs,
  shardOf,
  snapRecs,
  spreadWin,
  startOfDay,
  takeRemote,
  viewLoad,
  viewSave,
} from './cardCore';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）の index.html から、bridge.ts より前に読む。
 * ページの本体（<script id="app">。ふつうの script）が共通の処理（src/lib/cardCore.ts）を window.CardCore から使えるようにする。
 * 各ページの bridge.ts は手でマージするファイルなので、別のファイルにしている（src/lib/cardLimitsPage.ts と同じ）。
 */
const api = { DAY, startOfDay, dayKey, mdOf, mdJa, nextJa, jstParts, jstTime, idHash, fixDue, alignDues, fmtIv, goodIv, esc, SPREAD_MIN_IV, spreadWin, moveRec, shardOf, canon, pickRec, takeRemote, snapRecs, restoreRecs, pruneUndone, viewSave, viewLoad };

declare global {
  interface Window {
    CardCore?: typeof api;
  }
}

window.CardCore = api;
