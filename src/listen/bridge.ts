// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts）のときは、ほかより先に端末の保存を差し替える
import { showSpectateBar, spectating, viewUid } from '../lib/spectate';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, initializeFirestore, setDoc } from 'firebase/firestore';
import { firebaseConfig } from '../firebaseConfig';
import { readHomeLogin, writeHomeLogin } from '../lib/homeLogin';
import { decrypt, importKey } from '../rashinban/kke1';
import { audioPath, changed, fromDocs, isAdminAudio, isRecordKey, LS_KEYS, merge, metaKey, toDocs, type Docs } from './sync';

/**
 * 東大リスニング（listen/index.html）の読み込みと、記録の保存先（docs/LISTEN.md）。
 *
 * - 設問・放送文（東大の入試問題の文字起こし）は public/listen/data.bin に、音声は別のリポジトリ kyotsu-kakomon-data の
 *   enc/listen/audio/<名前>.mp3.bin に、どちらも暗号化して置く（公開リポジトリに平文で置かない）。
 *   形（KKE1）と鍵は受験の羅針盤・共通テスト過去問演習と同じで、鍵は catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。
 *   この端末に覚えておき（localStorage の listen-key:{uid}）、次からはすぐ開く。覚えていた鍵が今の鍵と違えば覚え直して開き直す。
 * - 勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と覚えた鍵があれば、ログインの確認を待たずに開く（羅針盤と同じ）。
 * - ページの本体（<script type="text/x-listen" id="app">）はアーティファクト版と同じで、記録は localStorage に置く。
 *   ここで localStorage への書き込みを見張り、アカウント（Firestore の users/{uid}/listen/…）にも送る。開くときはアカウントの新しいほうを先に取り込む
 *   （決まりは src/listen/sync.ts。ルールは users/{uid}/** のまま）。
 * - 本体は window.LISTEN を使う：json('q' | 's') で設問・放送文、audio(名前) で音声の blob の URL、prefetch(名前) で次の音声を先に用意。
 * - キムタツ2冊（kb・ks）の音声は管理者だけ（本人の希望・2026-12-11「過去問だけ見せる」）。管理者だけが読める鍵 adminkeys/listen で
 *   暗号化し直して enc/listen/admin/ に置いてある。鍵が読めないとき（管理者でない）は kimutatsu を false にし、本体はキムタツの一覧を出さない
 *   （body に nokt を付けて、見出しと注記のキムタツの部分も隠す）。管理者の鍵もこの端末に覚えておく（listen-key2:{uid}）。
 */

type Bundle = { v: number; q: Record<string, unknown>; s: Record<string, unknown> };
type Listen = {
  json: (name: 'q' | 's') => Promise<unknown>;
  audio: (rel: string) => Promise<string>;
  prefetch: (rel: string) => void;
  /** キムタツ2冊を出すか（管理者の鍵が読めたとき） */
  kimutatsu: boolean;
};

declare global {
  interface Window {
    LISTEN?: Listen;
  }
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
const keyLs = (uid: string) => 'listen-key:' + uid;
const adminKeyLs = (uid: string) => 'listen-key2:' + uid;
/** アカウントに送る間隔（再生中は位置が数秒ごとに変わるので、まとめて送る） */
const PUSH_MS = 10_000;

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

/** 管理者だけが読める鍵（キムタツ2冊の音声）。管理者でなければ permission-denied */
async function adminKeyText(): Promise<string> {
  const s = await getDoc(doc(db, 'adminkeys', 'listen'));
  const k: unknown = s.exists() ? s.data().key : '';
  return typeof k === 'string' ? k : '';
}

/** キムタツ2冊の鍵を用意する。読めなければ（管理者でない・電波がない）null。覚えた鍵があればすぐ返し、あとで今の鍵と比べる */
async function adminKey(uid: string): Promise<CryptoKey | null> {
  const ls = adminKeyLs(uid);
  const saved = lsGet(ls);
  const fresh = adminKeyText();
  fresh.catch(() => {});
  if (saved) {
    try {
      const key = await importKey(saved);
      fresh.then(
        (f) => {
          if (f === saved) return;
          lsSet(ls, f || null);
          location.reload();
        },
        (e) => {
          if (!denied(e)) return;
          lsSet(ls, null);
          location.reload();
        },
      );
      return key;
    } catch {
      lsSet(ls, null);
    }
  }
  try {
    const f = await Promise.race([fresh, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
    if (!f) return null;
    const key = await importKey(f);
    lsSet(ls, f);
    return key;
  } catch {
    return null;
  }
}

/* ---------- 音声 ---------- */

/** 開いた音声の blob の URL。今のと次のくらいを残し、古いものは消す（メモリを使いすぎないように） */
const audioCache = new Map<string, Promise<string>>();
const KEEP = 4;

function audioOf(key: CryptoKey, rel: string): Promise<string> {
  const hit = audioCache.get(rel);
  if (hit) {
    audioCache.delete(rel);
    audioCache.set(rel, hit);
    return hit;
  }
  const p = Promise.resolve()
    .then(() => fetch(audioPath(rel)))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((buf) => decrypt(key, buf))
    .then((plain) => URL.createObjectURL(new Blob([plain], { type: 'audio/mpeg' })));
  p.catch(() => audioCache.delete(rel));
  audioCache.set(rel, p);
  while (audioCache.size > KEEP) {
    const [old, op] = audioCache.entries().next().value as [string, Promise<string>];
    audioCache.delete(old);
    void op.then((u) => setTimeout(() => URL.revokeObjectURL(u), 60_000), () => {});
  }
  return p;
}

/* ---------- 記録（この端末とアカウント） ---------- */

type Meta = { at: Record<string, number> };

function readMeta(uid: string): Meta {
  try {
    const m = JSON.parse(lsGet(metaKey(uid)) || 'null') as Meta | null;
    if (m && m.at && typeof m.at === 'object') return { at: { ...m.at } };
  } catch {
    // 読めなければ最初から
  }
  return { at: {} };
}

/** この端末の記録を、覚えた時刻と合わせて文書の形にする（消した書き込みも v: '' で残す） */
function localDocs(meta: Meta): Docs {
  const now = toDocs(lsGet);
  const out: Docs = {};
  for (const name of new Set([...Object.keys(now), ...Object.keys(meta.at)])) out[name] = { v: now[name] ?? '', at: meta.at[name] ?? 0 };
  return out;
}

async function remoteDocs(uid: string): Promise<Docs> {
  const s = await getDocs(collection(db, 'users', uid, 'listen'));
  const out: Docs = {};
  s.forEach((d) => {
    const x = d.data();
    if (typeof x.v === 'string' && typeof x.at === 'number') out[d.id] = { v: x.v, at: x.at };
  });
  return out;
}

/** 開くときに一度、アカウントと合わせる（電波がなければ合わせずに開き、あとで送る） */
async function pull(uid: string, meta: Meta): Promise<{ push: string[]; ok: boolean }> {
  const local = localDocs(meta);
  let remote: Docs;
  try {
    remote = await Promise.race([
      remoteDocs(uid),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 6000)),
    ]);
  } catch {
    // 合わせられなかった：この端末の記録のまま開く。このあと変えた分だけ送り、次に開いたときに合わせる
    return { push: [], ok: false };
  }
  const { merged, push } = merge(local, remote, Date.now());
  const vals: Record<string, string> = {};
  for (const [n, r] of Object.entries(merged)) {
    meta.at[n] = r.at;
    if (r.v) vals[n] = r.v;
  }
  const ls = fromDocs(vals);
  lsSet(LS_KEYS.state, ls.state);
  lsSet(LS_KEYS.marks, ls.marks);
  lsSet(LS_KEYS.ink, ls.ink);
  lsSet(metaKey(uid), JSON.stringify(meta));
  return { push, ok: true };
}

/** localStorage への書き込みを見張り、変わった文書をまとめてアカウントに送る */
function watch(uid: string, meta: Meta, first: string[]) {
  const dirty = new Set(first);
  let last = toDocs(lsGet);
  let timer = 0;
  let busy = false;

  const flush = async () => {
    timer = 0;
    if (busy || !dirty.size) return;
    busy = true;
    const names = [...dirty];
    dirty.clear();
    const cur = toDocs(lsGet);
    try {
      await Promise.all(names.map((n) => setDoc(doc(db, 'users', uid, 'listen', n), { v: cur[n] ?? '', at: meta.at[n] || Date.now() })));
      say(''); // うまく送れたときは何も出さない（2026-12-21 説明文の点検。listen/index.html の .sync:empty）
    } catch {
      for (const n of names) dirty.add(n);
      say('記録をアカウントに送れませんでした。この端末には残っています（つながったら送ります）');
    } finally {
      busy = false;
    }
    if (dirty.size) schedule();
  };
  const schedule = () => {
    if (!timer) timer = window.setTimeout(() => void flush(), PUSH_MS);
  };

  const onWrite = () => {
    const now = toDocs(lsGet);
    const t = Date.now();
    for (const n of changed(last, now)) {
      meta.at[n] = t;
      dirty.add(n);
    }
    last = now;
    lsSet(metaKey(uid), JSON.stringify(meta));
    if (dirty.size) schedule();
  };

  // ページの本体は localStorage.setItem で記録を書く。Storage の setItem を包んで、記録のキーのときだけ知らせを受ける
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
    orig.call(this, k, v);
    if (this === localStorage && isRecordKey(k)) onWrite();
  };
  // 閉じる・別のアプリに移るときは待たずに送る
  const now = () => {
    if (timer) clearTimeout(timer);
    void flush();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') now();
  });
  window.addEventListener('pagehide', now);
  if (dirty.size) schedule();
}

/* ---------- 開く ---------- */

async function openData(buf: ArrayBuffer, k: string): Promise<{ b: Bundle; key: CryptoKey }> {
  const key = await importKey(k);
  const b = JSON.parse(new TextDecoder().decode(await decrypt(key, buf))) as Bundle;
  if (!b || typeof b.q !== 'object' || typeof b.s !== 'object') throw new Error('データの形が違います');
  return { b, key };
}

async function run(uid: string, b: Bundle, key: CryptoKey) {
  // 見るだけモード：記録は見る人のものを読み、送らない（watch しない）。キムタツ2冊は管理者だけのものなので、見る人と同じく出さない
  const spec = spectating();
  const k2 = spec ? null : await adminKey(uid);
  const keyFor = (rel: string) => (isAdminAudio(rel) ? k2 : key);
  window.LISTEN = {
    json: async (name) => (name === 'q' ? b.q : b.s),
    audio: (rel) => {
      const k = keyFor(rel);
      return k ? audioOf(k, rel) : Promise.reject(new Error('この音声は管理者だけが聞けます'));
    },
    prefetch: (rel) => {
      const k = keyFor(rel);
      if (k) void audioOf(k, rel).catch(() => {});
    },
    kimutatsu: !!k2,
  };
  if (!k2) document.body.classList.add('nokt');
  const who = viewUid(uid);
  const meta = readMeta(who);
  const { push, ok } = await pull(who, meta);
  if (!spec) watch(who, meta, push);
  say(
    spec
      ? ok
        ? '見るだけで開いています。ここで操作しても保存されません'
        : '見る人の記録を読めませんでした。電波のよい所で開き直してください'
      : ok
        ? ''
        : '電波がないため、記録はこの端末に保存しています（つながったら送ります）',
  );
  document.body.classList.remove('wl');
  const s = document.createElement('script');
  s.textContent = document.getElementById('app')?.textContent ?? '';
  document.body.append(s);
}

async function main() {
  const bin = fetch('data.bin', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  });
  bin.catch(() => {});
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
    say('データを読み込めませんでした。電波のよい所で開き直してください。');
    return;
  }
  const ls = keyLs(uid);
  const saved = lsGet(ls);
  const fresh = sharedKey();
  fresh.catch(() => {});
  if (saved) {
    try {
      const o = await openData(buf, saved);
      await run(uid, o.b, o.key);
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
    const o = await openData(buf, k);
    lsSet(ls, k);
    await run(uid, o.b, o.key);
  } catch {
    say('データを開けませんでした。ページを開き直してください。');
  }
}

showSpectateBar('../#/admin/progress');
void main();
