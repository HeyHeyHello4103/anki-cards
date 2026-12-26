// 共通の部品（ボタン・チップ・切り替え・タブ。src/lib/parts.css。勉強ホーム・過去問演習と同じ）
import '../lib/parts.css';
import { denied, lsGet, lsSet, sayIn, sharedKey, signedIn } from '../lib/bridgeCommon';
import { readHomeLogin, writeHomeLogin } from '../lib/homeLogin';
import { importKey } from './kke1';
import { addHomeLink, installData, runPage } from './run';

/**
 * 受験の羅針盤（rashinban/index.html）を開く前の準備。
 *
 * - ログインは勉強ホームと共通（同じサイト・同じ Firebase のアプリなので、ホームでログインしていればそのまま開く）。
 *   勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と、その人の覚えた鍵があれば、ログインの確認を待たずに開く。
 *   確認は後ろで続け、ログアウトされていた・別の人だったら、覚えたログインを消して開き直す。
 * - データは公開リポジトリに平文で置かず、public/rashinban/enc/ に暗号化して置く。鍵は共通テスト過去問演習と同じ
 *   catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。この端末に覚えておき、次からはすぐ開く。
 *   覚えていた鍵が Firestore のものと違っていたら、覚え直して開き直す。
 * - 鍵が用意できたら、ページの本体（<script type="text/x-rashinban">）を動かす（中身はアーティファクト版と同じ）。
 * 詳しくは docs/RASHINBAN.md。
 */

const keyLs = (uid: string) => 'rashinban-key:' + uid;

// Firebase の用意・端末の保存・ログインの確認・共通の鍵は src/lib/bridgeCommon.ts（6ページで共通）

/** 一覧の場所に案内を出す（link を渡すと勉強ホームへのリンクにする） */
function say(before: string, link?: string, after = '') {
  const p = document.createElement('p');
  p.className = 'empty';
  sayIn(p, before, link, after);
  document.getElementById('listView')?.replaceChildren(p);
}

async function main() {
  addHomeLink();
  // 勉強ホームで確かめたログインと、その人の覚えた鍵があれば、ログインの確認を待たずに開く（確認は後ろで続ける）
  const home = readHomeLogin();
  let user: { uid: string } | null;
  if (home && lsGet(keyLs(home.uid))) {
    user = { uid: home.uid };
    void signedIn.then((u) => {
      if (u && u.uid === home.uid) return;
      // ログアウトされていた・別の人だった：覚えたログインを消して、今度は確認を待って開き直す
      writeHomeLogin(null);
      location.reload();
    });
  } else {
    user = await signedIn;
  }
  if (!user) {
    say('ログインしていません。', '勉強ホームでログイン', 'してから開き直してください。');
    return;
  }
  const ls = keyLs(user.uid);
  const saved = lsGet(ls);
  const fresh = sharedKey();
  let k = saved;
  if (!k) {
    try {
      k = await fresh;
    } catch (e) {
      if (denied(e)) say('このページは登録した人だけが開けます。', '勉強ホーム', 'で利用登録を確かめてください。');
      else say('鍵を読み込めませんでした。電波のある場所で開き直してください。');
      return;
    }
    if (!k) {
      say('鍵がまだ用意されていません。管理者に知らせてください。');
      return;
    }
    lsSet(ls, k);
  } else {
    // 覚えていた鍵ですぐ開き、裏で今の鍵と比べる（電波がなければ比べずにそのまま使う）
    fresh.then(
      (f) => {
        if (f && f !== saved) {
          lsSet(ls, f);
          location.reload();
        }
      },
      (e) => {
        if (denied(e)) {
          lsSet(ls, null);
          location.reload();
        }
      },
    );
  }
  let key: CryptoKey;
  try {
    key = await importKey(k);
  } catch {
    lsSet(ls, null);
    say('鍵が正しくありません。開き直してください。');
    return;
  }
  installData(key);
  runPage();
}

void main();
