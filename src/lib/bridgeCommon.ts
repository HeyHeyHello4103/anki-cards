import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, getDocFromServer, initializeFirestore, runTransaction, setDoc, type DocumentData } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';
import { firestoreNet } from './firestoreNet';

/**
 * 勉強ホームの外のページ（暗記カード・東大リスニング・受験の羅針盤）を開く部分（各ページの bridge.ts）で共通の処理。
 * 前は6つの bridge.ts がそれぞれ同じものを書いていた（2026-12-23 のコードの点検の6。2026-12-25 にここへまとめた）。
 *
 * - Firebase の用意（ページごとに1つ。勉強ホームの src/lib/firebase.ts とは別で、端末に読み込みを残さない形のまま。通信の方式は src/lib/firestoreNet.ts で共通）
 * - ログインの確認を待つ（signedIn）、端末の保存（lsGet・lsSet）、ページ下の案内（say）
 * - 共通の鍵（catalog/kakomon の key。古文漢文・一問一答・リスニング・羅針盤・共通テスト過去問演習で同じ）
 * - ページの本体が使う保存先の名前（"data/users/{id}/{名前}"）を users/{uid}/{ページ}/{名前} に置きかえる窓口
 * 保存先の名前・鍵の置き場所・端末の保存の名前は前と同じ（変えると記録や鍵が読めなくなる）。
 * 見るだけモード（src/lib/spectate.ts）はここでは読まない。使うページの bridge.ts がいちばん先に読む（羅針盤は使わない）。
 */

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Safari のときだけ通信の方式を変える（src/lib/firestoreNet.ts）
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true, ...firestoreNet() });

/** 端末に残っているログイン状態（勉強ホームと共通）が読み込まれるのを待つ */
export const signedIn = new Promise<User | null>((resolve) => {
  const off = onAuthStateChanged(auth, (user) => {
    off();
    resolve(user);
  });
});

export function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

export function lsSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    // 覚えておけなくても、この回は開ける
  }
}

/** 案内の文を p に書く（link を渡すと勉強ホームへのリンクにする） */
export function sayIn(p: HTMLElement | null, before: string, link?: string, after = '') {
  if (!p) return;
  p.textContent = before;
  if (link) {
    const a = document.createElement('a');
    a.href = '../';
    a.textContent = link;
    p.append(a, after);
  }
}

/** ページ下の案内の欄（#sync）に出す */
export const say = (before: string, link?: string, after = '') => sayIn(document.getElementById('sync'), before, link, after);

/** 共通の鍵（catalog/kakomon の key。読めるのは利用者、書けるのは管理者） */
export async function sharedKey(): Promise<string> {
  const s = await getDoc(doc(db, 'catalog', 'kakomon'));
  const k: unknown = s.exists() ? s.data().key : '';
  return typeof k === 'string' ? k : '';
}

/** Firestore のルールで断られたか（利用登録がない） */
export const denied = (e: unknown) => (e as { code?: string })?.code === 'permission-denied';

export type Snap = { exists: boolean; data: () => DocumentData | undefined };
export type DocRef = {
  /** アカウントから読む。つながらなければ例外（端末に残っている前の中身を、今の中身として返さない） */
  get: () => Promise<Snap>;
  set: (data: DocumentData) => Promise<void>;
  /**
   * 読んで、fn が返した中身を書く。読むのと書くのを1つにまとめるので、あいだに別の端末が書いたら読み直してからやり直し、つながらなければ例外にして何も書かない
   * （前は「読む」「書く」が別々で、書く途中で電波が切れると、つながったときに古い中身で上書きすることがあった。2026-12-29）
   */
  merge: (fn: (s: Snap) => DocumentData) => Promise<void>;
};
export type Bridge = { use: (name: string) => Promise<unknown> };

/**
 * ページの本体が使う保存先の名前（"data/users/{id}/{名前}"）から、Firestore の文書の名前を取り出す。
 * drop があれば名前の頭から落とす（古文漢文は k330-、地理は chiri-、一問一答は ichimon-。和文英訳はそのまま）。
 */
export function docName(path: string, drop?: RegExp): string {
  const m = /^data\/users\/[^/]+\/([^/]+)$/.exec(path);
  if (!m) throw new Error('保存先の形が違います: ' + path);
  return drop ? m[1].replace(drop, '') : m[1];
}

/** users/{uid}/{sub}/{名前} を、ページの本体が使う形（get・set・merge）で渡す */
export function pageDocRef(uid: string, sub: string, name: string): DocRef {
  const ref = doc(db, 'users', uid, sub, name);
  return {
    get: async () => {
      const s = await getDocFromServer(ref);
      return { exists: s.exists(), data: () => s.data() };
    },
    set: (data) => setDoc(ref, data),
    merge: (fn) =>
      runTransaction(db, async (tx) => {
        const s = await tx.get(ref);
        tx.set(ref, fn({ exists: s.exists(), data: () => s.data() }));
      }),
  };
}
