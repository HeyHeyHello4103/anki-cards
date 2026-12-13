// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts）のときは、ほかより先に端末の保存を差し替える
import { showSpectateBar, spectating, viewUid } from '../lib/spectate';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, initializeFirestore, setDoc, type DocumentData } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';

/**
 * 和文英訳 復習カード（wabun/index.html）の読み込みと、記録の保存先。
 *
 * - カードの中身（本や問題集の文・模範解答）は公開リポジトリに平文で置かず、public/wabun/data.bin に暗号化して置く。
 *   鍵はこの端末・本人のアカウント（users/{uid}/wabun/key）・利用者みんなが読める catalog/wabun の順に探す。
 *   catalog/wabun は管理者がこのページを開いたときに入る（書けるのは管理者だけ）。どこにもなければ、
 *   記録のファイル（wabun-records.json）を選んでもらって受け取る。データの作り直しは tools/wabun-data.mjs（docs/WABUN.md）。
 * - ページの本体（<script id="app">）はアーティファクト版と同じで、window.claude.use("db" / "user") で保存先を受け取る。
 *   ここでは同じ形の窓口を、このサイトのログインと Firestore につなぐ（"data/users/{id}/{名前}" → users/{uid}/wabun/{名前}）。
 */

type Bundle = { v: number; decks: unknown; cz: unknown; files: Record<string, string> };
type Snap = { exists: boolean; data: () => DocumentData | undefined };
type DocRef = { get: () => Promise<Snap>; set: (data: DocumentData) => Promise<void> };
type Bridge = { use: (name: string) => Promise<unknown> };
type RecordsFile = { app?: unknown; key?: unknown; cards?: unknown };

declare global {
  interface Window {
    __wabunReady?: (bridge: Bridge) => void;
    __wabunPending?: RecordsFile | null;
    WABUN?: { decks: unknown; cz: unknown; url: (name: string) => string };
  }
}

const KEY_LS = 'wabun-cards-key';
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
const el = (id: string) => document.getElementById(id) as HTMLElement;

/** 端末に残っているログイン状態（共通ホームと共通）が読み込まれるのを待つ */
const signedIn = new Promise<User | null>((resolve) => {
  const off = onAuthStateChanged(auth, (user) => {
    off();
    resolve(user);
  });
});
const keyRef = (uid: string) => doc(db, 'users', uid, 'wabun', 'key');
const sharedKeyRef = doc(db, 'catalog', 'wabun');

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
    // 保存できなくても、この回は使える
  }
}

/** data.bin（先頭12バイトが IV、残りが AES-256-GCM で暗号化した gzip の JSON）を開く。鍵が違えば例外 */
async function openBundle(buf: ArrayBuffer, k: string): Promise<Bundle> {
  const raw = Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
  const text = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text) as Bundle;
}

/** 共通ホームへのリンクつきの案内を、ページ下の記録の説明の欄に出す */
function setSync(before: string, link?: string, after = '') {
  const p = el('sync');
  p.textContent = before;
  if (link) {
    const a = document.createElement('a');
    a.href = '../';
    a.textContent = link;
    p.append(a, after);
  }
}

function docRef(uid: string, path: string): DocRef {
  const m = /^data\/users\/[^/]+\/([^/]+)$/.exec(path);
  if (!m) throw new Error('保存先の形が違います: ' + path);
  const ref = doc(db, 'users', uid, 'wabun', m[1]);
  return {
    get: async () => {
      const s = await getDoc(ref);
      return { exists: s.exists(), data: () => s.data() };
    },
    set: (data) => setDoc(ref, data),
  };
}

const bridge: Bridge = {
  use: async (name) => {
    const user = await signedIn;
    if (!user) return null;
    // 記録を読む人（見るだけモードなら見る人。書き込みは src/lib/firestoreGuard.ts が止める）
    const uid = viewUid(user.uid);
    if (name === 'user') return { id: async () => uid };
    if (name === 'db') return { doc: (path: string) => docRef(uid, path) };
    return null;
  },
};

/** カードの中身を渡して、ページの本体を動かす */
function run(bundle: Bundle) {
  const urls = new Map<string, string>();
  window.WABUN = {
    decks: bundle.decks,
    cz: bundle.cz,
    url: (name) => {
      let u = urls.get(name);
      if (!u) {
        const text = bundle.files[name];
        u = text === undefined ? name : URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        urls.set(name, u);
      }
      return u;
    },
  };
  window.__wabunReady?.(bridge);
  document.body.classList.remove('wl');
  setSync(spectating() ? '見るだけで開いています。ここで操作しても保存されません' : '記録はこの端末に保存されています');
  const s = document.createElement('script');
  s.textContent = el('app').textContent ?? '';
  document.body.append(s);
  void signedIn.then((user) => {
    if (!user) setSync('ログインしていないため、記録はこの端末だけに保存されます。', 'ホームでログイン', 'してから開き直してください。');
  });
}

/** 鍵がアカウントになければ入れておく（別の端末でもそのまま開けるように）。
 *  利用者みんなが読める catalog/wabun にもなければ入れる（書けるのは管理者だけなので、ほかの人では失敗して何もしない） */
async function keepKey(k: string) {
  const user = await signedIn;
  if (!user) return;
  try {
    const s = await getDoc(keyRef(user.uid));
    if (s.data()?.k !== k) await setDoc(keyRef(user.uid), { k, at: Date.now() });
  } catch {
    // 次に開いたときにもう一度確かめる
  }
  try {
    const s = await getDoc(sharedKeyRef);
    if (s.data()?.k !== k) await setDoc(sharedKeyRef, { k, at: Date.now() });
  } catch {
    // 管理者でなければ書けない
  }
}

/** アカウントの鍵、なければ利用者みんなが読める鍵 */
async function accountKey(uid: string): Promise<string | null> {
  for (const ref of [keyRef(uid), sharedKeyRef]) {
    try {
      const k = (await getDoc(ref)).data()?.k;
      if (typeof k === 'string') return k;
    } catch {
      // 読めなければ次を見る
    }
  }
  return null;
}

/** 鍵がまだないとき：ログイン・利用登録をしてもらうか、記録のファイルを選んでもらう */
async function askForFile(user: User | null, buf: ArrayBuffer) {
  if (!user) {
    setSync('ログインしていません。', 'ホームでログイン', 'してから開き直してください。');
    return;
  }
  const member = await getDoc(doc(db, 'members', (user.email ?? '').toLowerCase())).then(
    (s) => s.exists(),
    () => false,
  );
  if (!member) {
    setSync('利用登録がまだです。', 'ホームで招待コードを入力', 'して登録してから開き直してください。');
    return;
  }
  setSync('');
  const lead = el('migLead');
  const leadText = lead.textContent;
  lead.textContent =
    'アーティファクト版の記録のファイル（wabun-records.json）を持っていれば選んでください。カードと今までの記録が読み込まれます。持っていない人は、管理者がこのページを一度開いたあとに開き直すと使えます。';
  const msg = el('migMsg');
  const file = el('migFile') as HTMLInputElement;
  el('mig').hidden = false;
  file.onchange = async () => {
    const f = file.files?.[0];
    if (!f) return;
    file.value = '';
    let o: RecordsFile | null = null;
    try {
      o = JSON.parse(await f.text()) as RecordsFile;
    } catch {
      o = null;
    }
    if (!o || o.app !== 'wabun-cards' || typeof o.key !== 'string') {
      msg.textContent = 'このファイルは記録のファイルではありません';
      return;
    }
    let bundle: Bundle;
    try {
      bundle = await openBundle(buf, o.key);
    } catch {
      msg.textContent = 'このファイルではカードを開けませんでした';
      return;
    }
    lsSet(KEY_LS, o.key);
    void keepKey(o.key);
    lead.textContent = leadText;
    window.__wabunPending = o;
    run(bundle);
  };
}

async function main() {
  let buf: ArrayBuffer;
  try {
    const r = await fetch('data.bin', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    buf = await r.arrayBuffer();
  } catch {
    setSync('カードを読み込めませんでした。電波のよい所で開き直してください');
    return;
  }
  // 1. この端末に保存した鍵
  const local = lsGet(KEY_LS);
  if (local) {
    try {
      run(await openBundle(buf, local));
      void keepKey(local);
      return;
    } catch {
      lsSet(KEY_LS, null);
    }
  }
  // 2. アカウントに保存した鍵（なければ利用者みんなが読める鍵）
  const user = await signedIn;
  if (user) {
    const k = await accountKey(user.uid);
    if (k) {
      try {
        const bundle = await openBundle(buf, k);
        lsSet(KEY_LS, k);
        run(bundle);
        void keepKey(k);
        return;
      } catch {
        // 開けなければ、記録のファイルから鍵を受け取る
      }
    }
  }
  // 3. まだ鍵がない
  await askForFile(user, buf);
}

/**
 * 開いたままの画面やホーム画面のアプリ、戻る操作で出た前の画面が、古いページのまま残らないようにする
 * （本人の報告・2026-12-07「前のがそのまま残ってる」）。画面に戻ったときに公開中の版（version.json）を確かめ、
 * 新しくなっていたら読み込み直す。記録は評価するたびに保存しているので、読み込み直しても消えない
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
showSpectateBar('../#/admin/progress');
void main();
