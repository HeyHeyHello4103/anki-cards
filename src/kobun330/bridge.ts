// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts）のときは、ほかより先に端末の保存を差し替える（src/lib/kke1CardPage.ts がいちばん先に読む）
import { startKke1CardPage } from '../lib/kke1CardPage';
import type { Bridge } from '../lib/bridgeCommon';

/**
 * 古文・漢文 復習カード（kobun330/index.html。古文単語330と精選漢文）の読み込みと、記録の保存先（docs/KOBUN330.md）。
 *
 * - カードの中身（本の文字起こし）は公開リポジトリに平文で置かず、public/kobun330/data.bin に暗号化して置く。
 *   精選漢文のカードも同じ data.bin の kanbun に入れる（ないときは古文単語330だけ出す）。
 *   形（KKE1）と鍵は受験の羅針盤と同じで、鍵は catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。
 *   この端末に覚えておき（localStorage の kobun330-key:{uid}）、次からはすぐ開く。覚えていた鍵が今の鍵と違えば覚え直して開き直す。
 * - 勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と覚えた鍵があれば、ログインの確認を待たずに開く（羅針盤と同じ）。
 *   確認は後ろで続け、ログアウトされていた・別の人だったら、覚えたログインを消して開き直す。
 * - ページの本体（<script type="text/x-kobun330" id="app">）はアーティファクト版と同じで、window.claude.use("db" / "user") で
 *   保存先を受け取る。ここでは同じ形の窓口を、このサイトのログインと Firestore につなぐ
 *   （"data/users/{id}/k330-srs-0" → users/{uid}/kobun330/srs-0。ルールは users/{uid}/** のまま）。
 * - 開く処理は一問一答と共通（src/lib/kke1CardPage.ts。2026-12-25 にまとめた）。ここはこのページの違い（保存先の名前・鍵の名前・中身の形）だけ。
 */

type Bundle = { v: number; words: unknown[]; furoku: unknown[]; kanbun?: unknown };

declare global {
  interface Window {
    __k330Ready?: (bridge: Bridge) => void;
    K330?: { words: unknown[]; furoku: unknown[]; kanbun?: unknown };
  }
}

startKke1CardPage<Bundle>({
  sub: 'kobun330',
  keyPrefix: 'kobun330-key:',
  drop: /^k330-/,
  check: (x) => {
    const b = x as Bundle;
    if (!b || !Array.isArray(b.words) || !Array.isArray(b.furoku)) throw new Error('カードの形が違います');
    return b;
  },
  expose: (b, bridge) => {
    window.K330 = { words: b.words, furoku: b.furoku, kanbun: b.kanbun };
    window.__k330Ready?.(bridge);
  },
});
