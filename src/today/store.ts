import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CARD_SOURCES, readDay, readOffer, readReport, type CardReport, type CardSource, type DayList, type Offer } from './logic';

/**
 * 「今日やること」の保存先（docs/TODAY.md）。どれも firestore.rules の users/{uid}/** のまま（本人が読み書き、管理者は読むだけ）。
 * - users/{uid}/today/{学習日 YYYY-MM-DD} … その日のリスト（items・hide・at）
 * - users/{uid}/{wabun|kobun330|chiri}/today … 暗記カードの各ページが書く今日の残り（ここでは読むだけ）
 * - users/{uid}/home/offer … 朝の案の合言葉（code）。本人が作る
 * - users/{uid}/inbox/{合言葉} … 毎朝の Claude がログインなしで書く今日の案（day・items・note）。ここでは読むだけ。
 *   ログインなしで書けるのは firestore.rules の inbox の決まりだけ（合言葉が合い、形が合うとき）
 * キーの名前と形を変えると、保存したリストと各ページの知らせが読めなくなるので変えない。
 */
const dayRef = (uid: string, day: string) => doc(db, 'users', uid, 'today', day);

export function watchDay(uid: string, day: string, cb: (d: DayList) => void, onError: (e: Error) => void) {
  return onSnapshot(dayRef(uid, day), (s) => cb(readDay(s.exists() ? s.data() : null)), onError);
}

export function saveDay(uid: string, day: string, d: DayList): Promise<void> {
  return setDoc(dayRef(uid, day), { items: d.items, hide: d.hide, off: d.off, at: Date.now() });
}

export function watchReports(uid: string, cb: (src: CardSource, r: CardReport | null) => void): () => void {
  const offs = CARD_SOURCES.map(({ src }) =>
    onSnapshot(
      doc(db, 'users', uid, src, 'today'),
      (s) => cb(src, readReport(s.exists() ? s.data() : null)),
      () => cb(src, null),
    ),
  );
  return () => offs.forEach((off) => off());
}

const codeRef = (uid: string) => doc(db, 'users', uid, 'home', 'offer');

export function watchOfferCode(uid: string, cb: (code: string | null) => void, onError: (e: Error) => void) {
  return onSnapshot(
    codeRef(uid),
    (s) => {
      const c = s.exists() ? s.data().code : null;
      cb(typeof c === 'string' && c ? c : null);
    },
    onError,
  );
}

export function saveOfferCode(uid: string, code: string): Promise<void> {
  return setDoc(codeRef(uid), { code, at: Date.now() });
}

export function watchOffer(uid: string, code: string, cb: (o: Offer | null) => void) {
  return onSnapshot(
    doc(db, 'users', uid, 'inbox', code),
    (s) => cb(readOffer(s.exists() ? s.data() : null)),
    () => cb(null),
  );
}
