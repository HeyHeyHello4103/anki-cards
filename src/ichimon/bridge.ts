// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts）のときは、ほかより先に端末の保存を差し替える
import { showSpectateBar, spectating, viewUid } from '../lib/spectate';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, initializeFirestore, setDoc, type DocumentData } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';
import { readHomeLogin, writeHomeLogin } from '../lib/homeLogin';
import { decrypt, importKey } from '../rashinban/kke1';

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
 */

type Bundle = { v: number; decks: unknown[] };
type Snap = { exists: boolean; data: () => DocumentData | undefined };
type DocRef = { get: () => Promise<Snap>; set: (data: DocumentData) => Promise<void> };
type Bridge = { use: (name: string) => Promise<unknown> };

declare global {
  interface Window {
    __ichimonReady?: (bridge: Bridge) => void;
    ICHIMON?: { data: Bundle };
  }
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
const keyLs = (uid: string) => 'ichimon-key:' + uid;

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

/** ページが使う保存先の名前を、Firestore の users/{uid}/ichimon/{名前} に置きかえる（先頭の ichimon- は落とす） */
function docName(path: string): string {
  const m = /^data\/users\/[^/]+\/([^/]+)$/.exec(path);
  if (!m) throw new Error('保存先の形が違います: ' + path);
  return m[1].replace(/^ichimon-/, '');
}

function docRef(uid: string, path: string): DocRef {
  const ref = doc(db, 'users', uid, 'ichimon', docName(path));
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
    // 記録を読む人（見るだけモードなら見る人。書き込みは src/lib/firestoreGuard.ts が止める）
    const uid = viewUid(user.uid);
    if (name === 'user') return { id: async () => uid };
    if (name === 'db') return { doc: (path: string) => docRef(uid, path) };
    return null;
  },
};

async function openData(buf: ArrayBuffer, k: string): Promise<Bundle> {
  const plain = await decrypt(await importKey(k), buf);
  const b = JSON.parse(new TextDecoder().decode(plain)) as Bundle;
  if (!b || !Array.isArray(b.decks) || !b.decks.length) throw new Error('カードの形が違います');
  return b;
}

/** カードの中身を渡して、ページの本体を動かす */
function run(b: Bundle) {
  window.ICHIMON = { data: b };
  window.__ichimonReady?.(bridge);
  document.body.classList.remove('wl');
  say(spectating() ? '見るだけで開いています。ここで操作しても保存されません' : '記録はこの端末に保存されています');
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

showSpectateBar('../#/admin/progress');
void main();
