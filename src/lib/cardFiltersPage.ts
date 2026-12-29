import { drawFilterRows } from './cardFilters';

/** 暗記カードのページの本体（<script id="app">）が、絞り込みの行（src/lib/cardFilters.ts）を window.CardFilters から使えるようにする。index.html で bridge.ts より前に読む */
const api = { drawFilterRows };

declare global {
  interface Window {
    CardFilters?: typeof api;
  }
}

window.CardFilters = api;
