import { arrayUnion, doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { cleanArch, cleanStrokes, type Stroke } from './ink';

/**
 * 書き込みの保存先：Firestore の users/{uid}/kakoset_ink/{セットの id}~{問題の id}（本人が読み書き。ルールは users/{uid}/** のまま）。
 * 中身は { s：線の一覧（src/kakoset/ink.ts の Stroke）, upd：変えた時刻, arch：しまった前の回の書き込みの回数 }。
 * 「白紙から解き直す」でしまった書き込みは …~{回数} の別のドキュメント（{ s, upd }）。
 * 端末にも保存されるので（src/lib/firebase.ts の persistentLocalCache）、電波がなくても書けて、つながったら送られる。
 * 記録（users/{uid}/kakoset）とは別の場所なので、書き込みが多くても記録のドキュメントは大きくならない。
 */
const COL = 'kakoset_ink';
const ref = (uid: string, id: string) => doc(db, 'users', uid, COL, id);

/** 書き込みのドキュメントの id（/ は使えないので _ にする） */
export const inkId = (setId: string, pid: string) => `${setId}~${pid}`.replace(/\//g, '_');
/**
 * 冊子（ページ画像）の上の書き込みのドキュメントの、問題の側の id。文字版とは段落の並びが違うので別に覚える。
 * 冊子と文字版の両方がある問題だけで使う（文字版と、冊子しかない問題は今までどおり …~{問題の id}）。回数は数字なので …~{回数} とは重ならない
 */
export const bookletPid = (pid: string) => `${pid}~p`;
export const archId = (id: string, n: number) => `${id}~${n}`;

export type InkDoc = { s: Stroke[]; arch: number[]; upd: number };

export async function loadInk(uid: string, id: string): Promise<InkDoc> {
  const d = await getDoc(ref(uid, id));
  const v = d.exists() ? d.data() : {};
  return { s: cleanStrokes(v.s), arch: cleanArch(v.arch), upd: typeof v.upd === 'number' ? v.upd : 0 };
}

export function saveInk(uid: string, id: string, s: Stroke[]) {
  return setDoc(ref(uid, id), { s, upd: Date.now() }, { merge: true });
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
