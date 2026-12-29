import { arrayUnion, doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { cleanArch, cleanStrokes, inkFits, mergeStrokes, type Stroke } from './ink';

/**
 * 書き込みの保存先：Firestore の users/{uid}/kakoset_ink/{セットの id}~{問題の id}（本人が読み書き。ルールは users/{uid}/** のまま）。
 * 中身は { s：線の一覧（src/kakoset/ink.ts の Stroke）, upd：変えた時刻, arch：しまった前の回の書き込みの回数 }。
 * 「白紙から解き直す」でしまった書き込みは …~{回数} の別のドキュメント（{ s, upd }）。
 * 端末にも保存されるので（src/lib/firebase.ts の persistentLocalCache）、電波がなくても書けて、つながったら送られる。
 * 記録（users/{uid}/kakoset）とは別の場所なので、書き込みが多くても記録のドキュメントは大きくならない。
 * 1つのドキュメントに入りきらない書き込み（src/kakoset/ink.ts の inkFits）は、この端末の localStorage に残す（saveInkLocal）。
 */
const COL = 'kakoset_ink';
const ref = (uid: string, id: string) => doc(db, 'users', uid, COL, id);

/** 書き込みのドキュメントの id（/ は使えないので _ にする） */
export const inkId = (setId: string, pid: string) => `${setId}~${pid}`.replace(/\//g, '_');
/**
 * 冊子（ページ画像）の上の書き込みのドキュメントの、問題の側の id。文字版とは段落の並びが違うので別に覚える。
 * 冊子しかない問題では、ページを欄の幅いっぱいに出したときの書き込みに使う（前の狭い幅の書き込みは …~{問題の id} のまま。keepsOldWidth）。
 * 回数は数字なので …~{回数} とは重ならない
 */
export const bookletPid = (pid: string) => `${pid}~p`;
export const archId = (id: string, n: number) => `${id}~${n}`;

/** local：保存先より新しい、この端末だけの書き込み（入りきらなかったもの）を出している */
export type InkDoc = { s: Stroke[]; arch: number[]; upd: number; local?: boolean };

/* ---------- 保存先に入りきらない書き込みの、この端末の控え ----------
   localStorage の ks:inkbk:{uid}:{ドキュメントの id} に { s, upd }。保存先に送れたら（その時刻より古い控えだけ）消す。
   見るだけモードでは localStorage がページの中だけの入れ物に替わっているので、見ている人の端末には残らない（src/lib/spectate.ts） */
const bkKey = (uid: string, id: string) => `ks:inkbk:${uid}:${id}`;

/** この端末に残す。残せたら true */
export function saveInkLocal(uid: string, id: string, s: Stroke[], upd: number): boolean {
  try {
    localStorage.setItem(bkKey(uid, id), JSON.stringify({ s, upd }));
    return true;
  } catch {
    return false;
  }
}

/** この端末の控え（なければ null） */
export function readInkLocal(uid: string, id: string): { s: Stroke[]; upd: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(bkKey(uid, id)) ?? 'null') as { s?: unknown; upd?: unknown } | null;
    if (!v || typeof v !== 'object') return null;
    const s = cleanStrokes(v.s);
    return s.length ? { s, upd: typeof v.upd === 'number' ? v.upd : 0 } : null;
  } catch {
    return null;
  }
}

/** 保存先に upd の時刻の書き込みが入ったので、それより古い控えを消す（あとから書いた控えは残す） */
export function dropInkLocal(uid: string, id: string, upd: number) {
  const b = readInkLocal(uid, id);
  if (!b || b.upd > upd) return;
  try {
    localStorage.removeItem(bkKey(uid, id));
  } catch {
    // 消せなくても、次に読むとき古いとわかる
  }
}

/* ---------- 保存先の書き込みを読めていないあいだに書いた分の、この端末の控え ----------
   localStorage の ks:inkw:{uid}:{ドキュメントの id} に { s, upd }（電波がないとき・読み込みが終わる前。2026-12-29）。
   前の書き込みがあるかわからないまま保存先に書くと、前の書き込みを消してしまう。読めたら mergeStrokes で合わせてから送り、送れたら消す。
   localStorage に書けないときは、ページを開いているあいだだけ waitMem に覚えておく */
const waitPre = (uid: string) => `ks:inkw:${uid}:`;
const waitMem = new Map<string, { s: Stroke[]; upd: number }>();

/** 控える（線がなければ控えを消す）。この端末に残せたら true */
export function saveInkWait(uid: string, id: string, s: Stroke[], upd: number): boolean {
  const k = waitPre(uid) + id;
  waitMem.delete(k);
  try {
    if (s.length) localStorage.setItem(k, JSON.stringify({ s, upd }));
    else localStorage.removeItem(k);
    return true;
  } catch {
    waitMem.set(k, { s, upd });
    return false;
  }
}

export function readInkWait(uid: string, id: string): { s: Stroke[]; upd: number } | null {
  const k = waitPre(uid) + id;
  const m = waitMem.get(k);
  if (m) return m;
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? 'null') as { s?: unknown; upd?: unknown } | null;
    const s = cleanStrokes(v?.s);
    return s.length ? { s, upd: typeof v?.upd === 'number' ? v.upd : 0 } : null;
  } catch {
    return null;
  }
}

/** upd の時刻までの控えを消す（あとから書いた控えは残す） */
export function dropInkWait(uid: string, id: string, upd = Infinity) {
  const b = readInkWait(uid, id);
  if (b && b.upd <= upd) saveInkWait(uid, id, [], 0);
}

/** ほかの問題に残っている控えを、保存先の書き込みと合わせて送る（open は開いている問題。そちらは画面で合わせる） */
export async function syncInkWait(uid: string, open: string) {
  const pre = waitPre(uid);
  let keys = [...waitMem.keys()];
  try {
    keys = [...new Set([...keys, ...Object.keys(localStorage)])];
  } catch {
    // 端末の控えを見られなければ、覚えている分だけ
  }
  for (const id of keys.filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length))) {
    const w = id === open ? null : readInkWait(uid, id);
    if (!w) continue;
    try {
      const s = mergeStrokes((await loadInk(uid, id)).s, w.s);
      const upd = Date.now();
      if (inkFits(s)) {
        await saveInk(uid, id, s, upd);
        dropInkLocal(uid, id, upd);
      } else if (!saveInkLocal(uid, id, s, upd)) continue;
      dropInkWait(uid, id, w.upd);
    } catch {
      return; // 電波がない：控えは残っているので、次に読めたときに
    }
  }
}

/** 書き込みを読む。この端末の控えのほうが新しければ、そちらを出す（local） */
export async function loadInk(uid: string, id: string): Promise<InkDoc> {
  const d = await getDoc(ref(uid, id));
  const v = d.exists() ? d.data() : {};
  const doc0: InkDoc = { s: cleanStrokes(v.s), arch: cleanArch(v.arch), upd: typeof v.upd === 'number' ? v.upd : 0 };
  const b = readInkLocal(uid, id);
  if (b && b.upd > doc0.upd) return { ...doc0, s: b.s, upd: b.upd, local: true };
  if (b) dropInkLocal(uid, id, doc0.upd);
  return doc0;
}

/**
 * 冊子しかない問題を、前の狭い幅のまま出すか（wide は欄の幅いっぱいにしてからの書き込み。なければ null）。
 * 書き込みの座標は欄の幅が基準なので、狭い幅のときに書いた線は、ページの幅を変えると位置がずれる。
 * 両方に書き込みがあるとき（前の版の画面が残っていた端末で書いたとき）は、あとから書いたほうに合わせる
 */
export const oldWidthWins = (old: InkDoc, wide: InkDoc | null) => old.s.length > 0 && (!wide?.s.length || old.upd > wide.upd);

/** 冊子しかない問題を、前の狭い幅のまま出すか。前の書き込みがあるか確かめられないときは、ずれないように狭い幅のまま */
export async function keepsOldWidth(uid: string, setId: string, pid: string): Promise<boolean> {
  try {
    const old = await loadInk(uid, inkId(setId, pid));
    if (!old.s.length) return false;
    return oldWidthWins(old, await loadInk(uid, inkId(setId, bookletPid(pid))));
  } catch {
    return true;
  }
}

export function saveInk(uid: string, id: string, s: Stroke[], upd = Date.now()) {
  return setDoc(ref(uid, id), { s, upd }, { merge: true });
}

/**
 * 今の書き込みを n 回目としてしまい、今のほうは白紙にする（2つをまとめて書く。片方だけ書かれることはない）。
 * 端末にはすぐ入るので画面は待たない。返す Promise はサーバーに届いたら終わる（失敗を知らせるため）
 */
export function archiveInk(uid: string, id: string, n: number, s: Stroke[]) {
  const b = writeBatch(db);
  b.set(ref(uid, archId(id, n)), { s, upd: Date.now() });
  b.set(ref(uid, id), { s: [], upd: Date.now(), arch: arrayUnion(n) }, { merge: true });
  return b.commit();
}

export async function loadArchive(uid: string, id: string, n: number): Promise<Stroke[]> {
  const d = await getDoc(ref(uid, archId(id, n)));
  return d.exists() ? cleanStrokes(d.data().s) : [];
}
