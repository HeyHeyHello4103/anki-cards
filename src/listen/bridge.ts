// 見るだけモード（管理者が利用者の画面を見る。src/lib/spectate.ts）のときは、ほかより先に端末の保存を差し替える
import { showSpectateBar, spectating, viewUid } from '../lib/spectate';
import { db, denied, lsGet, lsSet, say, sharedKey, signedIn } from '../lib/bridgeCommon';
import { collection, doc, getDoc, getDocsFromServer, runTransaction, type DocumentSnapshot } from 'firebase/firestore';
import { readHomeLogin, writeHomeLogin } from '../lib/homeLogin';
import { decrypt, importKey } from '../rashinban/kke1';
import {
  audioPath,
  baseKey,
  baseOf,
  fromDocs,
  INK,
  isAdminAudio,
  isRecordKey,
  keepKey,
  lastUser,
  LS_KEYS,
  merge,
  merge3,
  mergeRec,
  metaKey,
  OWNER_KEY,
  sameDoc,
  toDocs,
  type Base,
  type Docs,
  type Rec,
} from './sync';

/**
 * 東大リスニング（listen/index.html）の読み込みと、記録の保存先（docs/LISTEN.md）。
 *
 * - 設問・放送文（東大の入試問題の文字起こし）は public/listen/data.bin に、音声は別のリポジトリ kyotsu-kakomon-data の
 *   enc/listen/audio/<名前>.mp3.bin に、どちらも暗号化して置く（公開リポジトリに平文で置かない）。
 *   形（KKE1）と鍵は受験の羅針盤・共通テスト過去問演習と同じで、鍵は catalog/kakomon の key（読めるのは利用者、書けるのは管理者）。
 *   この端末に覚えておき（localStorage の listen-key:{uid}）、次からはすぐ開く。覚えていた鍵が今の鍵と違えば覚え直して開き直す。
 * - 勉強ホームで確かめたログイン（src/lib/homeLogin.ts）と覚えた鍵があれば、ログインの確認を待たずに開く（羅針盤と同じ）。
 * - ページの本体（<script type="text/x-listen" id="app">）はアーティファクト版と同じで、記録は localStorage に置く。
 *   ここで localStorage への書き込みを見張り、アカウント（Firestore の users/{uid}/listen/…）にも送る。開くときはアカウントの記録を先に合わせる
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
  /** 本体が入れる。端末の記録がほかの所の分で増えたとき、画面の記録を読み直す（書いている途中なら false）。first は初めて合わせたとき */
  reload?: (first: boolean) => boolean;
};

declare global {
  interface Window {
    LISTEN?: Listen;
  }
}

const keyLs = (uid: string) => 'listen-key:' + uid;
const adminKeyLs = (uid: string) => 'listen-key2:' + uid;
/** アカウントに送る間隔（再生中は位置が数秒ごとに変わるので、まとめて送る） */
const PUSH_MS = 10_000;

// Firebase の用意・端末の保存・案内・ログインの確認・共通の鍵は src/lib/bridgeCommon.ts（6ページで共通）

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

/** 端末の記録の3つのキーの中身そのまま */
type Raw = Record<Kind, string | null>;
type Meta = { at: Record<string, number> };

const readRaw = (): Raw => ({ state: lsGet(LS_KEYS.state), marks: lsGet(LS_KEYS.marks), ink: lsGet(LS_KEYS.ink) });
const rawDocs = (r: Raw) => toDocs((k) => (k === LS_KEYS.state ? r.state : k === LS_KEYS.marks ? r.marks : r.ink));

function parseMeta(raw: string | null): Meta {
  try {
    const m = JSON.parse(raw || 'null') as Meta | null;
    if (m && m.at && typeof m.at === 'object') return { at: { ...m.at } };
  } catch {
    // 読めなければ最初から
  }
  return { at: {} };
}
const readMeta = (uid: string): Meta => parseMeta(lsGet(metaKey(uid)));

/** 前にアカウントとそろえたときの控え。まだなければ、前の版から使っている端末かどうかを覚えて作る */
function readBase(uid: string): Base {
  try {
    const b = JSON.parse(lsGet(baseKey(uid)) || 'null') as Base | null;
    if (b && b.v && typeof b.v === 'object') return { old: !!b.old, v: { ...b.v } };
  } catch {
    // 読めなければ最初から（控えがなければ、合わせるときに何も消さない）
  }
  const b: Base = { old: Object.keys(readMeta(uid).at).length > 0, v: {} };
  writeBase(uid, b);
  return b;
}

type Kind = keyof typeof LS_KEYS;
const KINDS = Object.keys(LS_KEYS) as Kind[];
const kindOf = (name: string) => (name.startsWith(INK) ? 'ink' : name);

/** 端末の記録のほうだけがなくなっていたら（ブラウザが消した・しまえなかった）、控えも忘れる。「全部消した」とみなさないため */
function checkBase(uid: string) {
  const b = readBase(uid);
  const raw = readRaw();
  for (const n of Object.keys(b.v)) if ((raw as Record<string, string | null>)[kindOf(n)] === null) delete b.v[n];
  if (raw.state === null) b.old = false;
  writeBase(uid, b);
}

/**
 * この端末の記録を、覚えた時刻と合わせて文書の形にする。
 * 前はあったのに今はない書き込みは「全部消した」（v: ''）。書き込みのキーそのものがないときは、触っていないとみなして入れない。
 */
function localDocs(raw: Raw, meta: Meta, base: Base): Docs {
  const now = rawDocs(raw);
  const out: Docs = {};
  for (const [n, v] of Object.entries(now)) out[n] = { v, at: meta.at[n] ?? 0 };
  if (raw.ink === null) return out;
  for (const n of new Set([...Object.keys(meta.at), ...Object.keys(base.v)])) {
    if (n.startsWith(INK) && !(n in out)) out[n] = { v: '', at: meta.at[n] ?? 0 };
  }
  return out;
}

/** 合わせた結果を端末に書いているあいだ true。watch の見張りが、画面で変えた分と取り違えないため */
let merging = false;

/** 端末の記録を書き直す（中身が同じなら書かない）。返すのは、空きがなくて書けなかったもの（前の中身のまま残る） */
function writeDocs(before: Raw, docs: Record<string, string>): Set<string> {
  const next = fromDocs(docs);
  if (next.ink === null && before.ink !== null) next.ink = '{}';
  const bad = new Set<string>();
  merging = true;
  try {
    for (const k of KINDS) {
      if (next[k] === null || next[k] === before[k]) continue;
      lsSet(LS_KEYS[k], next[k]);
      if (lsGet(LS_KEYS[k]) !== next[k]) bad.add(k);
    }
  } finally {
    merging = false;
  }
  return bad;
}

/** 控えを書く。書けなければ控えごと消す（古い控えと比べると、消していない回を「消した」とみなすため。控えがなければ何も消さない） */
function writeBase(uid: string, base: Base) {
  const put = JSON.stringify(base);
  lsSet(baseKey(uid), put);
  if (lsGet(baseKey(uid)) !== put) lsSet(baseKey(uid), null);
}

const recOf = (d: DocumentSnapshot): Rec | undefined => {
  const x = d.data();
  return x && typeof x.v === 'string' && typeof x.at === 'number' ? { v: x.v, at: x.at } : undefined;
};

/** しまってある記録（別の人がログインしているあいだの分） */
function readKeep(uid: string): Raw {
  const out: Raw = { state: null, marks: null, ink: null };
  try {
    const k = JSON.parse(lsGet(keepKey(uid)) || 'null') as Partial<Raw> | null;
    if (k) for (const x of KINDS) if (typeof k[x] === 'string') out[x] = k[x] ?? null;
  } catch {
    // 読めなければ、しまったものはない
  }
  return out;
}

/** アカウントの記録を全部読む。電波がないときは失敗になる（getDocs だと「1件もない」が返り、空で上書きするもとになる） */
async function remoteDocs(uid: string): Promise<Docs> {
  const s = await getDocsFromServer(collection(db, 'users', uid, 'listen'));
  const out: Docs = {};
  s.forEach((d) => {
    const r = recOf(d);
    if (r) out[d.id] = r;
  });
  return out;
}

/**
 * 端末の記録を、今ログインしている人のものにする。前に別の人が使っていたら、その人の分を listen-keep:{uid} にしまい、
 * この人の分がしまってあれば出す。しまえなかった（端末の空きがない）ときは元のままにして false
 */
function claim(uid: string): boolean {
  let owner = lsGet(OWNER_KEY);
  if (!owner) {
    const metas: Record<string, Record<string, number>> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) ?? '';
        if (k.startsWith(metaKey(''))) metas[k.slice(metaKey('').length)] = parseMeta(lsGet(k)).at;
      }
    } catch {
      // 読めない端末では、記録も残っていない
    }
    owner = lastUser(metas, uid);
  }
  if (owner && owner !== uid) {
    const cur = readRaw();
    if (cur.state !== null || cur.marks !== null || cur.ink !== null) {
      const put = JSON.stringify(cur);
      for (const k of Object.values(LS_KEYS)) lsSet(k, null);
      lsSet(keepKey(owner), put);
      if (lsGet(keepKey(owner)) !== put) {
        for (const k of KINDS) lsSet(LS_KEYS[k], cur[k]);
        return false;
      }
    }
    const mine = readKeep(uid);
    for (const k of KINDS) if (mine[k] !== null) lsSet(LS_KEYS[k], mine[k]);
    const back = readRaw();
    if (KINDS.every((k) => back[k] === mine[k])) lsSet(keepKey(uid), null);
  }
  lsSet(OWNER_KEY, uid);
  return true;
}

/** アカウントの記録を全部読めたとき、端末の記録と合わせて書き直す。返すのは、アカウントに送る文書の名前 */
function takeAll(uid: string, remote: Docs): string[] {
  const raw = readRaw();
  const meta = readMeta(uid);
  const base = readBase(uid);
  const { merged, push } = merge(base, localDocs(raw, meta, base), remote, Date.now());
  const bad = writeDocs(raw, Object.fromEntries(Object.entries(merged).map(([n, r]) => [n, r.v])));
  // 端末に書けなかった分は、そろえたことにしない（控えだけ新しいと、次に「この端末で消した」とみなしてしまう）
  for (const [n, r] of Object.entries(merged)) if (!bad.has(kindOf(n))) meta.at[n] = r.at;
  for (const [n, r] of Object.entries(remote)) if (!bad.has(kindOf(n))) base.v[n] = baseOf(n, r.v);
  lsSet(metaKey(uid), JSON.stringify(meta));
  writeBase(uid, base);
  return push;
}

const OFFLINE = '電波がないため、記録はこの端末に保存しています（つながったら送ります）';
const wait = (ms: number) => new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms));
/** つながらないときに送り直す間隔。だんだん空ける（電波が戻った知らせがあれば、待たずに送る） */
const RETRY_MS = [10_000, 20_000, 40_000, 60_000];

/**
 * 端末の記録への書き込みを見張り、変わった文書をまとめてアカウントに送る。
 * - アカウントの記録を読めるまでは、何も送らない（opened が読めたときに、合わせてから送る）
 * - 送るときも、アカウントの今の中身を読んで、変えた所だけを足す（読むのと書くのを1つにする。別の端末の分を消さない）
 */
function watch(uid: string, first: string[] | null, late: () => Promise<Docs>) {
  let opened = first !== null;
  const dirty = new Set(first ?? []);
  /** 画面が今持っている記録。端末の記録とは、ほかのタブやアカウントの分だけ違うことがある */
  let view = readRaw();
  let timer = 0;
  let busy = false;
  let fails = 0;
  let reloading = 0;

  /** 端末の記録に画面が知らない分が増えたら、画面の記録も読み直してもらう（書いている途中なら少し待つ） */
  const refresh = (isFirst = false) => {
    if (reloading) return;
    reloading = window.setTimeout(() => {
      reloading = 0;
      const before = view;
      view = readRaw();
      if (window.LISTEN?.reload?.(isFirst)) return;
      view = before;
      reloading = window.setTimeout(() => {
        reloading = 0;
        refresh(isFirst);
      }, 1000);
    }, 0);
  };
  const viewIsOld = () => {
    const now = readRaw();
    return KINDS.some((k) => !sameDoc(view[k] ?? '', now[k] ?? ''));
  };

  /** 1つの文書を送る。送っている間に画面で変わった分は、次に送る */
  const send = async (name: string) => {
    const sent = localDocs(readRaw(), readMeta(uid), readBase(uid))[name];
    const ref = doc(db, 'users', uid, 'listen', name);
    const done = await runTransaction(db, async (tx) => {
      const r = recOf(await tx.get(ref));
      const v = mergeRec(name, readBase(uid), sent, r);
      if (r && sameDoc(v, r.v)) return r;
      const next: Rec = { v, at: Math.max(Date.now(), (r?.at ?? 0) + 1) };
      tx.set(ref, next);
      return next;
    });
    const raw = readRaw();
    const meta = readMeta(uid);
    const base = readBase(uid);
    const docs = rawDocs(raw);
    const now = localDocs(raw, meta, base)[name]?.v;
    const v = merge3(name, baseOf(name, sent?.v), now, done.v, { mineNewer: true });
    if (!sameDoc(v, done.v)) dirty.add(name);
    // 端末に書けなかったら、そろえたことにしない（takeAll と同じ）
    if (writeDocs(raw, { ...docs, [name]: v }).has(kindOf(name))) return;
    base.v[name] = baseOf(name, done.v);
    if (sameDoc(v, done.v)) meta.at[name] = done.at;
    lsSet(metaKey(uid), JSON.stringify(meta));
    writeBase(uid, base);
  };

  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = 0;
    if (busy || (opened && !dirty.size) || lsGet(OWNER_KEY) !== uid) return;
    busy = true;
    let ok = true;
    if (!opened) {
      try {
        for (const n of takeAll(uid, await Promise.race([late(), wait(30_000)]))) dirty.add(n);
        opened = true;
        if (viewIsOld()) refresh(true);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      const names = [...dirty];
      dirty.clear();
      const res = await Promise.allSettled(names.map((n) => Promise.race([send(n), wait(30_000)])));
      res.forEach((r, i) => {
        if (r.status === 'fulfilled') return;
        ok = false;
        dirty.add(names[i]);
      });
      if (viewIsOld()) refresh();
    }
    busy = false;
    fails = ok ? 0 : fails + 1;
    // うまく送れたときは何も出さない（2026-12-21 説明文の点検。listen/index.html の .sync:empty）
    say(ok ? '' : opened ? '記録をアカウントに送れませんでした。この端末には残っています（つながったら送ります）' : OFFLINE);
    if (!opened || dirty.size) schedule();
  };
  const schedule = () => {
    if (!timer) timer = window.setTimeout(() => void flush(), fails ? RETRY_MS[Math.min(fails, RETRY_MS.length) - 1] : PUSH_MS);
  };

  // ページの本体は localStorage.setItem で記録を書く。Storage の setItem を包んで、記録のキーのときだけ、
  // 画面で変えた所を端末の記録（ほかのタブの分も入っている）に足して書く
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
    if (merging || this !== localStorage || !isRecordKey(k)) {
      orig.call(this, k, v);
      return;
    }
    const kind = KINDS.find((x) => LS_KEYS[x] === k)!;
    const next: Raw = { ...view, [kind]: v };
    // 別のタブで別の人がログインしていたら、この人の分はしまってある所に足して、開き直す（次の人の記録に混ぜない）
    const gone = lsGet(OWNER_KEY) !== uid;
    const raw = gone ? readKeep(uid) : readRaw();
    const before = rawDocs(view);
    const after = rawDocs(next);
    const saved = rawDocs(raw);
    const out: Record<string, string> = {};
    let other = false;
    const names = Object.keys({ ...before, ...after, ...saved }).filter((n) => kindOf(n) === kind);
    const touched: string[] = [];
    for (const n of names) {
      const isInk = n.startsWith(INK);
      const theirs = saved[n] ?? (isInk && raw.ink !== null ? '' : undefined);
      const was = before[n] ?? (isInk ? '' : undefined);
      const same = sameDoc(theirs, was);
      out[n] = same
        ? (after[n] ?? '')
        : merge3(n, was === undefined ? undefined : baseOf(n, was), after[n] ?? (isInk ? '' : undefined), theirs, { mineNewer: true });
      if (!sameDoc(out[n], after[n])) other = true;
      if (!sameDoc(out[n], saved[n])) touched.push(n);
    }
    const put = other ? (fromDocs(out)[kind] ?? '{}') : v;
    if (gone) {
      orig.call(this, keepKey(uid), JSON.stringify({ ...raw, [kind]: put }));
      location.reload();
      return;
    }
    orig.call(this, k, put);
    view = next;
    if (touched.length) {
      const meta = readMeta(uid);
      const t = Date.now();
      for (const n of touched) {
        meta.at[n] = t;
        dirty.add(n);
      }
      lsSet(metaKey(uid), JSON.stringify(meta));
      schedule();
    }
    if (other) refresh();
  };

  // 閉じる・別のアプリに移るとき、電波が戻ったときは待たずに送る
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  window.addEventListener('pagehide', () => void flush());
  window.addEventListener('online', () => void flush());
  if (!opened || dirty.size) schedule();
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
  if (!spec) {
    if (!claim(who)) {
      say('この端末の保存の空きが足りないため、開けませんでした。');
      return;
    }
    checkBase(who);
  }
  // 開くときに一度、アカウントと合わせる。6秒で読めなければこの端末の記録のまま開き、読めたときに合わせる（それまでは送らない）
  let reading: Promise<Docs> | null = null;
  const late = () => {
    reading ??= remoteDocs(who).finally(() => (reading = null));
    return reading;
  };
  let push: string[] | null = null;
  try {
    push = takeAll(who, await Promise.race([late(), wait(6000)]));
  } catch {
    // 読めなかった
  }
  const ok = push !== null;
  if (!spec) watch(who, push, late);
  say(
    spec
      ? ok
        ? '見るだけで開いています。ここで操作しても保存されません'
        : '見る人の記録を読めませんでした。電波のよい所で開き直してください'
      : ok
        ? ''
        : OFFLINE,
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
