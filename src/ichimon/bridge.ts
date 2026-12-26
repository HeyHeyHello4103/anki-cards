// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts）のときは、ほかより先に端末の保存を差し替える（src/lib/kke1CardPage.ts がいちばん先に読む）
import { startKke1CardPage } from '../lib/kke1CardPage';
import type { Bridge } from '../lib/bridgeCommon';

/**
 * 共通テスト 一問一答カード（ichimon/index.html。過去問の「判断の根拠」から作った一問一答）の読み込みと、記録の保存先（docs/ICHIMON.md）。
 * 古文・漢文 復習カード（src/kobun330/bridge.ts）と同じ作り。
 *
 * - カードの中身（過去問演習の根拠と、そこから作ったカード）は公開リポジトリに平文で置かず、public/ichimon/data.bin に暗号化して置く。
 *   形（KKE1）と鍵は共通テスト過去問演習・受験の羅針盤と同じで、鍵は catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。
 *   この端末に覚えておき（localStorage の ichimon-key:{uid}）、次からはすぐ開く。覚えていた鍵が今の鍵と違えば覚え直して開き直す。
 * - 勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と覚えた鍵があれば、ログインの確認を待たずに開く（羅針盤と同じ）。
 *   確認は後ろで続け、ログアウトされていた・別の人だったら、覚えたログインを消して開き直す。
 * - ページの本体（<script type="text/x-ichimon" id="app">）は地理 一問一答カードと同じで、window.claude.use("db" / "user") で
 *   保存先を受け取る。ここでは同じ形の窓口を、このサイトのログインと Firestore につなぐ
 *   （"data/users/{id}/ichimon-srs-0" → users/{uid}/ichimon/srs-0。ルールは users/{uid}/** のまま）。
 * - 開く処理は古文・漢文と共通（src/lib/kke1CardPage.ts。2026-12-25 にまとめた）。ここはこのページの違い（保存先の名前・鍵の名前・中身の形）だけ。
 */

type Bundle = { v: number; decks: unknown[] };

declare global {
  interface Window {
    __ichimonReady?: (bridge: Bridge) => void;
    ICHIMON?: { data: Bundle };
  }
}

startKke1CardPage<Bundle>({
  sub: 'ichimon',
  keyPrefix: 'ichimon-key:',
  drop: /^ichimon-/,
  check: (x) => {
    const b = x as Bundle;
    if (!b || !Array.isArray(b.decks) || !b.decks.length) throw new Error('カードの形が違います');
    return b;
  },
  expose: (b, bridge) => {
    window.ICHIMON = { data: b };
    window.__ichimonReady?.(bridge);
  },
});
