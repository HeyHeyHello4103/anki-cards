import { collection, deleteField, doc, documentId, getDocs, onSnapshot, query, runTransaction, setDoc, where, type DocumentData, type DocumentReference } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CARD_SOURCES, GOAL_MAX, NO_PICK, readDay, readKyotsuSum, readOffer, readKinds, readPick, readReport, type CardReport, type CardSource, type DayKind, type DayList, type KyotsuSum, type Offer, type OfferPick } from './logic';

/**
 * 「今日やること」の保存先（docs/TODAY.md）。どれも firestore.rules の users/{uid}/** のまま（本人が読み書き、管理者は読むだけ）。
 * - users/{uid}/today/{学習日 YYYY-MM-DD} … その日のリスト（items・hide・off・koff・meta・at）
 * - users/{uid}/home/goal … 本人が書く長期の目標（text）。毎朝の Claude が読む要約に入れる
 * - users/{uid}/{wabun|kobun330|chiri}/today … 暗記カードの各ページが書く今日の残り（ここでは読むだけ）
 * - users/{uid}/home/offer … 朝の案の合言葉（code）と、毎朝自動で受け取るか（auto。docs/CLAUDE-OFFER.md）。なければ勉強ホームかサーバーが作る。
 *   案に入れてよいもの（allow・free。2026-12-15〜）もここに持つ
 * - users/{uid}/inbox/{合言葉} … 毎朝の Claude がログインなしで書く今日の案（day・items・note）。ここでは読むだけ。
 *   ログインなしで書けるのは firestore.rules の inbox の決まりだけ（合言葉が合い、形が合うとき）
 * - users/{uid}/kakomon_home/sum … 共通テスト過去問演習（kyotsu-kakomon）が書く、次の回の候補と今日の進み（ここでは読むだけ）
 * - users/{uid}/digest/{合言葉} … 毎朝の Claude が読む要約。ここは home、共通テスト側は kyotsu を書く（merge）。
 *   ログインなしで読めるのは firestore.rules の digest の決まりだけ（合言葉が合うときの get）
 * キーの名前と形を変えると、保存したリストと各ページの知らせが読めなくなるので変えない。
 */
const dayRef = (uid: string, day: string) => doc(db, 'users', uid, 'today', day);

/**
 * 1つの文書を見張る。電波がなくて保存先を読めず、この端末にも写しがないときは「まだ分からない」なので知らせない
 * （「ない」とみなすと、空の内容で上書きするもとになる。2026-12-29 の点検の A3）。sure は保存先から読んだものか
 */
function watchSure(ref: DocumentReference, cb: (data: DocumentData | null, sure: boolean) => void, onError: (e: Error) => void) {
  let last = '';
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (s) => {
      const sure = !s.metadata.fromCache;
      if (!sure && !s.exists()) return;
      const data = s.exists() ? s.data() : null;
      const now = (sure ? '1' : '0') + JSON.stringify(data);
      if (now === last) return;
      last = now;
      cb(data, sure);
    },
    onError,
  );
}

export function watchDay(uid: string, day: string, cb: (d: DayList, sure: boolean) => void, onError: (e: Error) => void) {
  return watchSure(dayRef(uid, day), (x, sure) => cb(readDay(x), sure), onError);
}

/**
 * その日の文書を、今の中身を読んでから直す（読むのと書くのを1つにする。変わらなければ書かない）。電波がないときは失敗になる（src/today/dayBox.ts が送り直す）。
 * koff（共通テスト過去問演習の共テ専用の案への返事）など、ここで扱わない項目には触らない
 */
export function writeDay(uid: string, day: string, change: (d: DayList) => DayList): Promise<DayList> {
  return runTransaction(db, async (tx) => {
    const s = await tx.get(dayRef(uid, day));
    const cur = readDay(s.exists() ? s.data() : null);
    const d = { ...change(cur), at: cur.at };
    if (JSON.stringify(d) === JSON.stringify(cur)) return cur;
    const put = { items: d.items, hide: d.hide, show: d.show, off: d.off, meta: d.meta, snap: d.snap, at: Date.now() };
    if (s.exists()) tx.update(dayRef(uid, day), put);
    else tx.set(dayRef(uid, day), put);
    return { ...d, at: put.at };
  });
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

/**
 * 合言葉と「毎朝自動で受け取る」（auto）と「Claudeの案に入れてよいもの」（pick）。auto は docs/CLAUDE-OFFER.md のサーバー側の案を受け取るかどうか。
 * 2026-12-12 からオンが初めの値（本人の希望「前日ログインしてる人全員に配布されるように」）。本人がオフにした（auto: false）ときだけオフ
 */
export function watchOfferCode(uid: string, cb: (code: string | null, auto: boolean, pick: OfferPick) => void, onError: (e: Error) => void) {
  return watchSure(
    codeRef(uid),
    (x) => {
      const c: unknown = x?.code;
      cb(typeof c === 'string' && c ? c : null, x?.auto !== false, x ? readPick(x) : NO_PICK);
    },
    onError,
  );
}

/** 「Claudeの案に入れてよいもの」を保存する（合言葉などほかの値はそのまま。本人の希望・2026-12-15） */
export function savePick(uid: string, pick: OfferPick): Promise<void> {
  return setDoc(
    codeRef(uid),
    {
      allow: pick.allow ?? deleteField(),
      free: pick.free ? deleteField() : false,
      texts: pick.texts.length ? pick.texts : deleteField(),
      yr: pick.yr.length ? pick.yr : deleteField(),
      pickAt: Date.now(),
    },
    { merge: true },
  );
}

/** 初めに戻す（選んだものと年度の範囲を消し、使ったことのある教材を全部入れる今までの形に。登録した教材はそのまま） */
export function resetPick(uid: string): Promise<void> {
  return setDoc(codeRef(uid), { allow: deleteField(), free: deleteField(), yr: deleteField(), pickAt: Date.now() }, { merge: true });
}

/** 合言葉を作る（「毎朝自動で受け取る」などほかの値はそのまま） */
export function saveOfferCode(uid: string, code: string, auto = false): Promise<void> {
  return setDoc(codeRef(uid), { code, at: Date.now(), ...(auto ? { auto: true } : {}) }, { merge: true });
}

/**
 * 合言葉がまだなければ作る（2026-12-12〜。毎朝の Claude の案を受け取り、要約を書くため）。
 * 手元の写しではなくサーバーの中身を見て決める（ほかの端末やサーバーがもう作っていたら何もしない）
 */
export function ensureOfferCode(uid: string, make: () => string): Promise<void> {
  return runTransaction(db, async (tx) => {
    const s = await tx.get(codeRef(uid));
    const c = s.exists() ? s.data().code : null;
    if (typeof c === 'string' && c) return;
    tx.set(codeRef(uid), { code: make(), at: Date.now() }, { merge: true });
  });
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

/** from 以上、to より前の日のリスト（前の日までの記録を要約に入れるため。1回読むだけ） */
export async function loadDays(uid: string, from: string, to: string): Promise<{ day: string; list: DayList }[]> {
  const q = query(collection(db, 'users', uid, 'today'), where(documentId(), '>=', from), where(documentId(), '<', to));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ day: d.id, list: readDay(d.data()) }));
}

const goalRef = (uid: string) => doc(db, 'users', uid, 'home', 'goal');

export function watchGoal(uid: string, cb: (text: string) => void) {
  return watchSure(
    goalRef(uid),
    (x) => {
      const t: unknown = x?.text;
      cb(typeof t === 'string' ? t.slice(0, GOAL_MAX) : '');
    },
    () => cb(''),
  );
}

export function saveGoal(uid: string, text: string): Promise<void> {
  return setDoc(goalRef(uid), { text: text.trim().slice(0, GOAL_MAX), at: Date.now() });
}

/* 本人が選んだ平日・休日（users/{uid}/home/days の k に 'YYYY-MM-DD': 'w' | 'h'） */
const kindsRef = (uid: string) => doc(db, 'users', uid, 'home', 'days');

export function watchKinds(uid: string, cb: (k: Record<string, DayKind>) => void) {
  return watchSure(
    kindsRef(uid),
    (x) => cb(readKinds(x?.k)),
    () => cb({}),
  );
}

/** 変わった日だけを書く（全部を上書きすると、まだ読めていない端末で、ほかの日に選んだ分が消える） */
export function saveKinds(uid: string, before: Record<string, DayKind>, after: Record<string, DayKind>): Promise<void> {
  const k: Record<string, unknown> = {};
  for (const d of new Set([...Object.keys(before), ...Object.keys(after)])) if (before[d] !== after[d]) k[d] = after[d] ?? deleteField();
  return setDoc(kindsRef(uid), { k, at: Date.now() }, { merge: true });
}
