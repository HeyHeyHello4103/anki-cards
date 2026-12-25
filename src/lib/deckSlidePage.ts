import './deckSlide.css';
import { slideDecks } from './deckSlide';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）の index.html から、bridge.ts より前に読む。
 * ページの本体（<script id="app">。ふつうの script）が、上のデッキの列をスライドにする処理（src/lib/deckSlide.ts）を window.DeckSlide から使えるようにする。
 * 各ページの bridge.ts は手でマージするファイルなので、別のファイルにしている（src/lib/cardLimitsPage.ts と同じ）。
 */
const api = { slideDecks };

declare global {
  interface Window {
    DeckSlide?: typeof api;
  }
}

window.DeckSlide = api;
