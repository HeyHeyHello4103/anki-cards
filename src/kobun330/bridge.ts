import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, initializeFirestore, setDoc, type DocumentData } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';
import { readHomeLogin, writeHomeLogin } from '../lib/homeLogin';
import { decrypt, importKey } from '../rashinban/kke1';

/**
 * 古文単語330 復習カード（kobun330/index.html）の読み込みと、記録の保存先（docs/KOBUN330.md）。
 *
 * - カードの中身（本の文字起こし）は公開リポジトリに平文で置かず、public/kobun330/data.bin に暗号化して置く。
 *   形（KKE1）と鍵は受験の羅針盤と同じで、鍵は catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。
 *   この端末に覚えておき（localStorage の kobun330-key:{uid}）、次からはすぐ開く。覚えていた鍵が今の鍵と違えば覚え直して開き直す。
 * - 勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と覚えた鍵があれば、ログインの確認を待たずに開く（羅針盤と同じ）。
 *   確認は後ろで続け、ログアウトされていた・別の人だったら、覚えたログインを消して開き直す。
 * - ページの本体（<script type="text/x-kobun330" id="app">）はアーティファクト版と同じで、window.claude.use("db" / "user") で
 *   保存先を受け取る。ここでは同じ形の窓口を、このサイトのログインと Firestore につなぐ
 *   （"data/users/{id}/k330-srs-0" → users/{uid}/kobun330/srs-0。ルールは users/{uid}/** のまま）。
 */

type Bundle = { v: number; words: unknown[]; furoku: unknown[] };
type Snap = { exists: boolean; data: () => DocumentData | undefined };
type DocRef = { get: () => Promise<Snap>; set: (data: DocumentData) => Promise<void> };
type Bridge = { use: (name: string) => Promise<unknown> };

declare global {
  interface Window {
    __k330Ready?: (bridge: Bridge) => void;
    K330?: { words: unknown[]; furoku: unknown[] };
  }
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
const keyLs = (uid: string) => 'kobun330-key:' + uid;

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

/** ページ下の案内の欄に出す（link を渡すと勉強ホームへのリンクにする） */
function say(before: string, link?: string, after = '') {
  const p = document.getElementById('sync');
  if (!p) return;
  p.textContent = before;
  if (link) {
    const a = document.createElement('a');
    a.href = '../';
    a.textContent = link;
    p.append(a, after);
  }
}

/** 端末に残っているログイン状態（勉強ホームと共通）が読み込まれるのを待つ */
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

/** ページが使う保存先の名前を、Firestore の users/{uid}/kobun330/{名前} に置きかえる（先頭の k330- は落とす） */
function docName(path: string): string {
  const m = /^data\/users\/[^/]+\/([^/]+)$/.exec(path);
  if (!m) throw new Error('保存先の形が違います: ' + path);
  return m[1].replace(/^k330-/, '');
}

function docRef(uid: string, path: string): DocRef {
  const ref = doc(db, 'users', uid, 'kobun330', docName(path));
  return {
    get: async () => {
      const s = await getDoc(ref);
      return { exists: s.exists(), data: () => s.data() };
    },
    set: (data) => setDoc(ref, data),
  };
}

/** 記録の保存先。ログインの確認が終わってから渡す（確認の前に書くと、ルールで断られるため） */
const bridge: Bridge = {
  use: async (name) => {
    const user = await signedIn;
    if (!user) return null;
    if (name === 'user') return { id: async () => user.uid };
    if (name === 'db') return { doc: (path: string) => docRef(user.uid, path) };
    return null;
  },
};

async function openData(buf: ArrayBuffer, k: string): Promise<Bundle> {
  const plain = await decrypt(await importKey(k), buf);
  const b = JSON.parse(new TextDecoder().decode(plain)) as Bundle;
  if (!b || !Array.isArray(b.words) || !Array.isArray(b.furoku)) throw new Error('カードの形が違います');
  return b;
}

/** カードの中身を渡して、ページの本体を動かす */
function run(b: Bundle) {
  window.K330 = { words: b.words, furoku: b.furoku };
  window.__k330Ready?.(bridge);
  document.body.classList.remove('wl');
  say('記録はこの端末に保存されています');
  const s = document.createElement('script');
  s.textContent = document.getElementById('app')?.textContent ?? '';
  document.body.append(s);
  void signedIn.then((user) => {
    if (!user) say('ログインしていないため、記録はこの端末だけに保存されます。', 'ホームでログイン', 'してから開き直してください。');
  });
}

async function main() {
  const bin = fetch('data.bin', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  });
  bin.catch(() => {});
  // 勉強ホームで確かめたログインと、その人の覚えた鍵があれば、ログインの確認を待たずに開く（確認は後ろで続ける）
  const home = readHomeLogin();
  let uid: string | null;
  if (home && lsGet(keyLs(home.uid))) {
    uid = home.uid;
    void signedIn.then((u) => {
      if (u && u.uid === home.uid) return;
      writeHomeLogin(null);
      location.reload();
    });
  } else {
    uid = (await signedIn)?.uid ?? null;
  }
  if (!uid) {
    say('ログインしていません。', 'ホームでログイン', 'してから開き直してください。');
    return;
  }
  let buf: ArrayBuffer;
  try {
    buf = await bin;
  } catch {
    say('カードを読み込めませんでした。電波のよい所で開き直してください。');
    return;
  }
  const ls = keyLs(uid);
  const saved = lsGet(ls);
  const fresh = sharedKey();
  fresh.catch(() => {});
  if (saved) {
    try {
      run(await openData(buf, saved));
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
      return;
    } catch {
      lsSet(ls, null);
    }
  }
  let k: string;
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
  try {
    const b = await openData(buf, k);
    lsSet(ls, k);
    run(b);
  } catch {
    say('カードを開けませんでした。ページを開き直してください。');
  }
}

/**
 * 開いたままの画面やホーム画面のアプリ、戻る操作で出た前の画面が、古いページのまま残らないようにする
 * （和文英訳 src/wabun/bridge.ts と同じ直し・2026-12-09）。画面に戻ったときに公開中の版（version.json）を確かめ、
 * 新しくなっていたら読み込み直す。評価した記録は端末（localStorage）にすぐ保存しているので、
 * アカウントへ送る前（20枚ごとの保存の途中）でも消えず、次に開いたときに送られる
 */
function watchVersion() {
  if (__APP_VERSION__ === 'dev') return;
  const check = async () => {
    try {
      const r = await fetch('../version.json', { cache: 'no-store' });
      if (!r.ok) return;
      const { version } = (await r.json()) as { version?: string };
      if (version && version !== __APP_VERSION__) location.reload();
    } catch {
      // 電波がないときは確かめない
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void check();
  });
}

watchVersion();
void main();
