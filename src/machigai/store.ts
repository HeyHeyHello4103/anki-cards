import { deleteField, doc, FieldPath, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { readDoc, type Card, type MDoc } from './logic';

/**
 * まちがいカードの保存先（docs/MACHIGAI.md）。
 * - users/{uid}/mcard/main … 本人の依頼（reqs）とカード（cards）。本人が読み書き、管理者は読むだけ（firestore.rules の users/{uid}/** のまま）
 * - card_req/{自動のid}    … AI に下書きを頼む置き場（だれでも読める。名前・メール・uid は入れない）
 * 共通テスト過去問演習（kyotsu-kakomon の src/mcard.js）も同じ形で書く。名前や形を変えると両方が読めなくなるので変えない。
 */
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

/** カードの記録（s）だけを置きかえる（1つ戻る。s がなければ消して未学習に）。入れ子のまま重ねる patch と違い、前の s の項目は残さない */
export function putState(uid: string, id: string, s: Card['s']) {
  return updateDoc(ref(uid), new FieldPath('cards', id, 's'), s ?? deleteField());
}
