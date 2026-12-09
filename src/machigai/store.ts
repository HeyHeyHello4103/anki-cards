import { addDoc, collection, deleteField, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { readDoc, type Card, type MDoc, type Req } from './logic';

/**
 * まちがいカードの保存先（docs/MACHIGAI.md）。
 * - users/{uid}/mcard/main … 本人の依頼（reqs）とカード（cards）。本人が読み書き、管理者は読むだけ（firestore.rules の users/{uid}/** のまま）
 * - card_req/{自動のid}    … AI に下書きを頼む置き場（だれでも読める。名前・メール・uid は入れない）
 * 共通テスト過去問演習（kyotsu-kakomon の src/mcard.js）も同じ形で書く。名前や形を変えると両方が読めなくなるので変えない。
 */
export const REQ_COL = 'card_req';
const ref = (uid: string) => doc(db, 'users', uid, 'mcard', 'main');

export function watchDoc(uid: string, cb: (d: MDoc) => void, err: (e: Error) => void): () => void {
  return onSnapshot(
    ref(uid),
    (s) => cb(readDoc(s.exists() ? s.data() : null)),
    (e) => err(e),
  );
}

/** 一部だけ書く（入れ子のまま重ねる。消すところは del を使う） */
export function patch(uid: string, part: Record<string, unknown>): Promise<void> {
  return setDoc(ref(uid), part, { merge: true });
}

export const del = deleteField;

export function putCard(uid: string, id: string, c: Card) {
  return patch(uid, { cards: { [id]: c } });
}

export function putReq(uid: string, id: string, r: Partial<Req>) {
  return patch(uid, { reqs: { [id]: r } });
}

/** 「変」：直した下書きを頼む。card_req に入れてから、本人の記録にも依頼として入れる */
export async function requestFix(uid: string, cardId: string, c: Card, why: string): Promise<string> {
  const r = await addDoc(collection(db, REQ_COL), {
    kind: 'bad',
    qid: c.src.qid.slice(0, 40),
    g: c.src.g,
    ref: c.src.ref.slice(0, 120),
    note: why.slice(0, 300),
    q: c.q.slice(0, 400),
    a: c.a.slice(0, 400),
    at: serverTimestamp(),
  });
  const now = Date.now();
  await patch(uid, {
    reqs: { [r.id]: { kind: 'bad', qid: c.src.qid, g: c.src.g, ref: c.src.ref, t: c.src.t, at: now, st: 'wait', card: cardId, why } },
    cards: { [cardId]: { bad: { why, at: now, req: r.id } } },
  });
  return r.id;
}
