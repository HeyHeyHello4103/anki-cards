import { deleteField, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CARD_SOURCES, readDay, readPrefMins, readKyotsuSum, readOffer, readReport, type CardReport, type CardSource, type DayList, type KyotsuSum, type Offer } from './logic';

/**
 * 「今日やること」の保存先（docs/TODAY.md）。どれも firestore.rules の users/{uid}/** のまま（本人が読み書き、管理者は読むだけ）。
 * - users/{uid}/today/{学習日 YYYY-MM-DD} … その日のリスト（items・hide・off・meta・at）
 * - users/{uid}/home/todayPref … 目安の覚え（mins：種類のキー → 分）。同じ種類の項目に次の日から同じ目安を入れる
 * - users/{uid}/{wabun|kobun330|chiri}/today … 暗記カードの各ページが書く今日の残り（ここでは読むだけ）
 * - users/{uid}/home/offer … 朝の案の合言葉（code）と、毎朝自動で受け取るか（auto。docs/CLAUDE-OFFER.md）。本人が作る
 * - users/{uid}/inbox/{合言葉} … 毎朝の Claude がログインなしで書く今日の案（day・items・note）。ここでは読むだけ。
 *   ログインなしで書けるのは firestore.rules の inbox の決まりだけ（合言葉が合い、形が合うとき）
 * - users/{uid}/kakomon_home/sum … 共通テスト過去問演習（kyotsu-kakomon）が書く、次の回の候補と今日の進み（ここでは読むだけ）
 * - users/{uid}/digest/{合言葉} … 毎朝の Claude が読む要約。ここは home、共通テスト側は kyotsu を書く（merge）。
 *   ログインなしで読めるのは firestore.rules の digest の決まりだけ（合言葉が合うときの get）
 * キーの名前と形を変えると、保存したリストと各ページの知らせが読めなくなるので変えない。
 */
const dayRef = (uid: string, day: string) => doc(db, 'users', uid, 'today', day);

export function watchDay(uid: string, day: string, cb: (d: DayList) => void, onError: (e: Error) => void) {
  return onSnapshot(dayRef(uid, day), (s) => cb(readDay(s.exists() ? s.data() : null)), onError);
}

export function saveDay(uid: string, day: string, d: DayList): Promise<void> {
  return setDoc(dayRef(uid, day), { items: d.items, hide: d.hide, off: d.off, meta: d.meta, at: Date.now() });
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

/** 合言葉と「毎朝自動で受け取る」（auto）。auto は docs/CLAUDE-OFFER.md のサーバー側の案を受け取るかどうか */
export function watchOfferCode(uid: string, cb: (code: string | null, auto: boolean) => void, onError: (e: Error) => void) {
  return onSnapshot(
    codeRef(uid),
    (s) => {
      const c = s.exists() ? s.data().code : null;
      cb(typeof c === 'string' && c ? c : null, s.exists() && s.data().auto === true);
    },
    onError,
  );
}

export function saveOfferCode(uid: string, code: string, auto = false): Promise<void> {
  return setDoc(codeRef(uid), { code, at: Date.now(), ...(auto ? { auto: true } : {}) });
}

/** 「毎朝自動で受け取る」のオン・オフ（合言葉はそのまま） */
export function saveOfferAuto(uid: string, auto: boolean): Promise<void> {
  return setDoc(codeRef(uid), { auto, autoAt: Date.now() }, { merge: true });
}

export function watchOffer(uid: string, code: string, cb: (o: Offer | null) => void) {
  return onSnapshot(
    doc(db, 'users', uid, 'inbox', code),
    (s) => cb(readOffer(s.exists() ? s.data() : null)),
    () => cb(null),
  );
}

export function watchKyotsuSum(uid: string, cb: (s: KyotsuSum | null) => void) {
  return onSnapshot(
    doc(db, 'users', uid, 'kakomon_home', 'sum'),
    (s) => cb(readKyotsuSum(s.exists() ? s.data() : null)),
    () => cb(null),
  );
}

export function saveDigest(uid: string, code: string, day: string, text: string): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'digest', code), { home: { day, at: Date.now(), text } }, { merge: true });
}

const prefRef = (uid: string) => doc(db, 'users', uid, 'home', 'todayPref');

export function watchPrefMins(uid: string, cb: (m: Record<string, number>) => void) {
  return onSnapshot(
    prefRef(uid),
    (s) => cb(readPrefMins(s.exists() ? s.data() : null)),
    () => cb({}),
  );
}

/** 目安を覚える（mins が null なら忘れる）。ほかの種類の覚えはそのまま */
export function savePrefMins(uid: string, key: string, mins: number | null): Promise<void> {
  return setDoc(prefRef(uid), { mins: { [key]: mins ?? deleteField() }, at: Date.now() }, { merge: true });
}
