import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { decrypt, importKey } from '../rashinban/kke1';
import type { Entry } from './format';
import type { Item, SetsData } from './logic';

/**
 * 過去問セットが読むデータ。どれも受験の羅針盤と同じ鍵（Firestore の catalog/kakomon。利用者みんなが読める）で暗号化してある。
 * - kakoset/sets.json.bin … 一覧と類題（tools/rashinban-sync.mjs の sets が作る）
 * - rashinban/enc/data/…  … 羅針盤の問題・解答・分析と図（羅針盤のページと同じファイル）
 * 鍵は羅針盤と同じ所（localStorage の rashinban-key:{uid}）に覚えておき、合わなければ読み直す。
 */

const lsKey = (uid: string) => 'rashinban-key:' + uid;

function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string | null) {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    // 覚えておけなくても、毎回 Firestore から読むだけ
  }
}

async function sharedKey(): Promise<string> {
  const s = await getDoc(doc(db, 'catalog', 'kakomon'));
  const k = s.exists() ? s.data().key : null;
  if (typeof k !== 'string' || !k) throw new Error('問題データの鍵がまだ用意されていません');
  return k;
}

let keyP: Promise<CryptoKey> | null = null;
let keyFresh = false;

function getKey(uid: string, fresh = false): Promise<CryptoKey> {
  if (keyP && (!fresh || keyFresh)) return keyP;
  const saved = fresh ? null : lsGet(lsKey(uid));
  keyFresh = !saved;
  keyP = (saved ? Promise.resolve(saved) : sharedKey().then((k) => (lsSet(lsKey(uid), k), k))).then(importKey);
  keyP.catch(() => {
    keyP = null;
  });
  return keyP;
}

export async function fetchPlain(uid: string, path: string): Promise<ArrayBuffer> {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`データを読み込めませんでした（${res.status}）`);
  const body = await res.arrayBuffer();
  try {
    return await decrypt(await getKey(uid), body);
  } catch (e) {
    // 覚えていた鍵が古い（暗号化し直した）ときは、Firestore の鍵で読み直す
    if (keyFresh) throw e;
    return decrypt(await getKey(uid, true), body);
  }
}

const json = async <T>(uid: string, path: string): Promise<T> =>
  JSON.parse(new TextDecoder().decode(await fetchPlain(uid, path))) as T;

let dataP: Promise<SetsData> | null = null;

/** 一覧と類題 */
export function loadSetsData(uid: string): Promise<SetsData> {
  if (!dataP) {
    dataP = json<SetsData>(uid, 'kakoset/sets.json.bin');
    dataP.catch(() => {
      dataP = null;
    });
  }
  return dataP;
}

const bundles = new Map<string, Promise<{ items?: Record<string, Entry> }>>();
const entries = new Map<string, Promise<Entry>>();

/** 1題の中身（問題・解答・分析） */
export function loadEntry(uid: string, it: Item): Promise<Entry> {
  let p = entries.get(it.id);
  if (!p) {
    if (it.b) {
      let b = bundles.get(it.b);
      if (!b) {
        b = json<{ items?: Record<string, Entry> }>(uid, `rashinban/enc/${it.b}.bin`);
        b.catch(() => bundles.delete(it.b as string));
        bundles.set(it.b, b);
      }
      p = b.then((j) => {
        const e = j.items?.[it.id];
        if (!e) throw new Error('この問題が見つかりませんでした');
        return e;
      });
    } else p = json<Entry>(uid, `rashinban/enc/data/items/${it.id}.json.bin`);
    p.catch(() => entries.delete(it.id));
    entries.set(it.id, p);
  }
  return p;
}

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const images = new Map<string, Promise<string>>();

/** 図（data/img/…）を復号して blob: の URL にする */
export function imageUrl(uid: string, path: string): Promise<string> {
  let u = images.get(path);
  if (!u) {
    u = fetchPlain(uid, `rashinban/enc/${path}.bin`).then((buf) => {
      const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
      return URL.createObjectURL(new Blob([buf], { type: TYPES[ext] ?? 'application/octet-stream' }));
    });
    u.catch(() => images.delete(path));
    images.set(path, u);
  }
  return u;
}
