import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, initializeFirestore, setDoc, type DocumentData } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';

/**
 * 地理 一問一答カード（chiri/index.html）の読み込みと、記録の保存先（docs/CHIRI.md）。和文英訳（src/wabun/bridge.ts）と同じ作り。
 *
 * - カードの中身（授業のプリントの問題と答えなど）は公開リポジトリに平文で置かず、public/chiri/data.bin に暗号化して置く。
 *   鍵はこの端末・本人のアカウント（users/{uid}/chiri/key）・利用者みんなが読める catalog/chiri の順に探す。
 *   catalog/chiri は管理者がこのページを開いたときに入る（書けるのは管理者だけ）。どこにもなければ、
 *   アーティファクト版の「記録を書き出す」で出た文字（鍵が入っている）を貼り付けてもらって受け取る。
 * - ページの本体（<script id="app">）はアーティファクト版と同じで、window.claude.use("db" / "user") で保存先を受け取る。
 *   ここでは同じ形の窓口を、このサイトのログインと Firestore につなぐ
 *   （"data/users/{id}/chiri-srs-0" → users/{uid}/chiri/srs-0、"data/users/{id}/imported" → users/{uid}/chiri/imported）。
 */

type Bundle = { v: number; data: unknown; maps: unknown };
type Snap = { exists: boolean; data: () => DocumentData | undefined };
type DocRef = { get: () => Promise<Snap>; set: (data: DocumentData) => Promise<void> };
type Bridge = { use: (name: string) => Promise<unknown> };
type Exported = { app?: unknown; key?: unknown; cards?: unknown };

declare global {
  interface Window {
    __chiriReady?: (bridge: Bridge) => void;
    __chiriPending?: Exported | null;
    CHIRI?: { data: unknown; maps: unknown };
  }
}

const KEY_LS = 'chiri-cards-key';
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
const el = (id: string) => document.getElementById(id) as HTMLElement;

/** 端末に残っているログイン状態（勉強ホームと共通）が読み込まれるのを待つ */
const signedIn = new Promise<User | null>((resolve) => {
  const off = onAuthStateChanged(auth, (user) => {
    off();
    resolve(user);
  });
});
const keyRef = (uid: string) => doc(db, 'users', uid, 'chiri', 'key');
const sharedKeyRef = doc(db, 'catalog', 'chiri');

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

/** 勉強ホームへのリンクつきの案内を、ページ下の記録の説明の欄に出す */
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

/** ページが使う保存先の名前を、Firestore の users/{uid}/chiri/{名前} に置きかえる（先頭の chiri- は落とす） */
function chiriDocName(path: string): string {
  const m = /^data\/users\/[^/]+\/([^/]+)$/.exec(path);
  if (!m) throw new Error('保存先の形が違います: ' + path);
  return m[1].replace(/^chiri-/, '');
}

function docRef(uid: string, path: string): DocRef {
  const ref = doc(db, 'users', uid, 'chiri', chiriDocName(path));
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
    if (name === 'user') return { id: async () => user.uid };
    if (name === 'db') return { doc: (path: string) => docRef(user.uid, path) };
    return null;
  },
};

/** カードの中身を渡して、ページの本体を動かす */
function run(bundle: Bundle) {
  window.CHIRI = { data: bundle.data, maps: bundle.maps };
  window.__chiriReady?.(bridge);
  document.body.classList.remove('wl');
  setSync('記録はこの端末に保存されています');
  const s = document.createElement('script');
  s.textContent = el('app').textContent ?? '';
  document.body.append(s);
  void signedIn.then((user) => {
    if (!user) setSync('ログインしていないため、記録はこの端末だけに保存されます。', 'ホームでログイン', 'してから開き直してください。');
  });
}

/** 鍵がアカウントになければ入れておく（別の端末でもそのまま開けるように）。
 *  利用者みんなが読める catalog/chiri にもなければ入れる（書けるのは管理者だけなので、ほかの人では失敗して何もしない） */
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

/** 貼り付けた文字を、アーティファクト版の書き出しとして読む。違えば null */
function parseExported(text: string): Exported | null {
  let o: unknown;
  try {
    o = JSON.parse(text.trim());
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const e = o as Exported;
  return e.app === 'chiri-cards' && e.cards && typeof e.cards === 'object' ? e : null;
}

/** 鍵がまだないとき：ログイン・利用登録をしてもらうか、アーティファクト版で書き出した文字を貼り付けてもらう */
async function askForText(user: User | null, buf: ArrayBuffer) {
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
    'アーティファクト版の下の「記録を書き出す」で出た文字を、すべてコピーして下に貼り付けてください。カードと今までの記録が読み込まれます。アーティファクト版を使っていない人は、管理者がこのページを一度開いたあとに開き直すと使えます。';
  const msg = el('migMsg');
  const tx = el('migTx') as HTMLTextAreaElement;
  el('mig').hidden = false;
  el('migGo').onclick = async () => {
    const o = parseExported(tx.value);
    if (!o || typeof o.key !== 'string') {
      msg.textContent = o ? 'この文字には鍵が入っていません。アーティファクト版をいちど開き直してから書き出してください' : '書き出した記録の文字ではありません。すべてコピーできているか確かめてください';
      return;
    }
    let bundle: Bundle;
    try {
      bundle = await openBundle(buf, o.key);
    } catch {
      msg.textContent = 'この文字ではカードを開けませんでした';
      return;
    }
    lsSet(KEY_LS, o.key);
    void keepKey(o.key);
    lead.textContent = leadText;
    tx.value = '';
    msg.textContent = '';
    window.__chiriPending = o;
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
        // 開けなければ、書き出した文字から鍵を受け取る
      }
    }
  }
  // 3. まだ鍵がない
  await askForText(user, buf);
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
