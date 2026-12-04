import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, getFirestore } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';
import { importKey } from './kke1';
import { addHomeLink, installData, runPage } from './run';

/**
 * 受験の羅針盤（rashinban/index.html）を開く前の準備。
 *
 * - ログインは勉強ホームと共通（同じサイト・同じ Firebase のアプリなので、ホームでログインしていればそのまま開く）。
 * - データは公開リポジトリに平文で置かず、public/rashinban/enc/ に暗号化して置く。鍵は共通テスト過去問演習と同じ
 *   catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。この端末に覚えておき、次からはすぐ開く。
 *   覚えていた鍵が Firestore のものと違っていたら、覚え直して開き直す。
 * - 鍵が用意できたら、ページの本体（<script type="text/x-rashinban">）を動かす（中身はアーティファクト版と同じ）。
 * 詳しくは docs/RASHINBAN.md。
 */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const keyLs = (uid: string) => 'rashinban-key:' + uid;

function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    // 覚えておけなくても、この回は開ける
  }
}

/** 一覧の場所に案内を出す（link を渡すと勉強ホームへのリンクにする） */
function say(before: string, link?: string, after = '') {
  const p = document.createElement('p');
  p.className = 'empty';
  p.textContent = before;
  if (link) {
    const a = document.createElement('a');
    a.href = '../';
    a.textContent = link;
    p.append(a, after);
  }
  document.getElementById('listView')?.replaceChildren(p);
}

const signedIn = new Promise<User | null>((resolve) => {
  const off = onAuthStateChanged(auth, (user) => {
    off();
    resolve(user);
  });
});

async function sharedKey(): Promise<string> {
  const s = await getDoc(doc(db, 'catalog', 'kakomon'));
  const k: unknown = s.exists() ? s.data().key : '';
  return typeof k === 'string' ? k : '';
}

const denied = (e: unknown) => (e as { code?: string })?.code === 'permission-denied';

async function main() {
  addHomeLink();
  const user = await signedIn;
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
