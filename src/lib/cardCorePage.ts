import {
  DAY,
  SPREAD_MIN_IV,
  alignDues,
  canon,
  dayKey,
  esc,
  fixDue,
  fixLast,
  fmtIv,
  goodIv,
  idHash,
  ivLen,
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
const api = { DAY, startOfDay, dayKey, mdOf, mdJa, nextJa, jstParts, jstTime, idHash, fixDue, fixLast, alignDues, fmtIv, ivLen, goodIv, esc, SPREAD_MIN_IV, spreadWin, moveRec, shardOf, canon, pickRec, takeRemote, snapRecs, restoreRecs, pruneUndone, viewSave, viewLoad };

declare global {
  interface Window {
    CardCore?: typeof api;
  }
}

window.CardCore = api;
