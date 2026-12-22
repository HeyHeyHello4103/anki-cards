import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getCountFromServer,
  getDocFromServer,
  getDocsFromServer,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  BACKUP_COL,
  backupDocs,
  isEmptySnapshot,
  makeLight,
  makeMeta,
  oldUserFields,
  sameSnapshot,
  splitBackup,
  type Data,
  type OldLight,
  type OldMeta,
  type OldSnapshot,
} from './oldCardsPlan';

/**
 * 旧暗記カード本体の片付け（バックアップ・削除・戻す）。管理の「旧暗記カード」から使う（src/pages/AdminOld.tsx）。
 * どれもサーバーから読み直してから動き、書いたあとも読み直して確かめる。決まりは src/lib/oldCardsPlan.ts。
 * 消せるのは cards/*・catalog/main（管理者が書ける）と、自分の users/{uid}/states/* と act・sum だけ。
 * ほかの人の users/{uid}/** は本人しか書けないので、ここでは消さない。
 */

const backupCol = (uid: string) => collection(db, 'users', uid, BACKUP_COL);
const backupRef = (uid: string, id: string) => doc(db, 'users', uid, BACKUP_COL, id);

/** 今の旧カードのデータ */
export async function readCurrent(uid: string): Promise<OldSnapshot> {
  const [cat, cards, states, user] = await Promise.all([
    getDocFromServer(doc(db, 'catalog', 'main')),
    getDocsFromServer(collection(db, 'cards')),
    getDocsFromServer(collection(db, 'users', uid, 'states')),
    getDocFromServer(doc(db, 'users', uid)),
  ]);
  return {
    catalog: cat.exists() ? (cat.data() as Data) : null,
    cards: Object.fromEntries(cards.docs.map((d) => [d.id, d.data() as Data])),
    states: Object.fromEntries(states.docs.map((d) => [d.id, d.data() as Data])),
    user: oldUserFields(user.data() as Data | undefined),
  };
}

/** 開いたときの見出しだけ（src/lib/oldCardsPlan.ts の makeLight）。読むのは1件ずつの文書3つと、cards/* の数だけ（中身は読まない） */
export async function readLight(uid: string): Promise<OldLight> {
  const [cat, chunks, user, meta] = await Promise.all([
    getDocFromServer(doc(db, 'catalog', 'main')),
    getCountFromServer(collection(db, 'cards')),
    getDocFromServer(doc(db, 'users', uid)),
    getDocFromServer(backupRef(uid, 'meta')),
  ]);
  return makeLight(
    cat.exists() ? (cat.data() as Data) : null,
    chunks.data().count,
    user.data() as Data | undefined,
    meta.exists() ? (meta.data() as Data) : null,
  );
}

/** バックアップ（なければ meta が null） */
export async function readBackup(uid: string): Promise<{ meta: OldMeta | null; snap: OldSnapshot; ids: string[] }> {
  const q = await getDocsFromServer(backupCol(uid));
  const docs = q.docs.map((d) => [d.id, d.data() as Data] as [string, Data]);
  return { ...splitBackup(docs), ids: docs.map(([id]) => id) };
}

/** バックアップを取る。読み直して元と同じだと確かめてから meta を書く */
export async function takeBackup(uid: string): Promise<OldMeta> {
  const cur = await readCurrent(uid);
  if (!cur.catalog && Object.keys(cur.cards).length === 0) throw new Error('旧カードのデータが見つかりません');
  const before = await readBackup(uid);
  if (before.meta?.deletedAt) throw new Error('前のバックアップのあとに消したデータがあります。先に「戻す」を使ってください');
  // 途中で止まっても「取れた」と見えないように、meta を先に消す
  if (before.ids.includes('meta')) await deleteDoc(backupRef(uid, 'meta'));
  const docs = backupDocs(cur);
  for (const [id, data] of docs) await setDoc(backupRef(uid, id), data);
  const keep = new Set(docs.map(([id]) => id));
  for (const id of before.ids) if (id !== 'meta' && !keep.has(id)) await deleteDoc(backupRef(uid, id));
  const check = await readBackup(uid);
  if (!sameSnapshot(check.snap, cur)) throw new Error('バックアップを読み直したら元と違っていました。もう一度試してください');
  const meta = makeMeta(cur, Date.now());
  await setDoc(backupRef(uid, 'meta'), meta);
  return meta;
}

/** 旧カードを消す。バックアップが今のデータとまったく同じときだけ */
export async function deleteOldCards(uid: string): Promise<void> {
  const bk = await readBackup(uid);
  if (!bk.meta || bk.meta.deletedAt) throw new Error('先にバックアップを取ってください');
  const cur = await readCurrent(uid);
  if (!sameSnapshot(bk.snap, cur)) throw new Error('バックアップのあとに旧カードのデータが変わっています。バックアップを取り直してください');
  const batch = writeBatch(db);
  for (const id of Object.keys(cur.states)) batch.delete(doc(db, 'users', uid, 'states', id));
  for (const id of Object.keys(cur.cards)) batch.delete(doc(db, 'cards', id));
  if (cur.catalog) batch.delete(doc(db, 'catalog', 'main'));
  if (Object.keys(cur.user).length) batch.set(doc(db, 'users', uid), { act: deleteField(), sum: deleteField() }, { merge: true });
  await batch.commit();
  await setDoc(backupRef(uid, 'meta'), { deletedAt: Date.now() }, { merge: true });
  const after = await readCurrent(uid);
  if (!isEmptySnapshot(after)) throw new Error('消したあとに読み直したら、まだ残っているものがありました');
}

/** バックアップから元に戻す。旧カードが空のときだけ */
export async function restoreOldCards(uid: string): Promise<void> {
  const bk = await readBackup(uid);
  if (!bk.meta) throw new Error('バックアップがありません');
  const cur = await readCurrent(uid);
  if (cur.catalog || Object.keys(cur.cards).length) throw new Error('旧カードがまだあるので戻せません');
  const s = bk.snap;
  for (const [id, data] of Object.entries(s.cards)) await setDoc(doc(db, 'cards', id), data);
  for (const [id, data] of Object.entries(s.states)) await setDoc(doc(db, 'users', uid, 'states', id), data);
  if (Object.keys(s.user).length) await setDoc(doc(db, 'users', uid), s.user, { merge: true });
  // 一覧は最後に（カードがそろってから見えるように）
  if (s.catalog) await setDoc(doc(db, 'catalog', 'main'), s.catalog);
  await setDoc(backupRef(uid, 'meta'), { deletedAt: deleteField(), restoredAt: Date.now() }, { merge: true });
  const after = await readCurrent(uid);
  if (!sameSnapshot(after, s)) throw new Error('戻したあとに読み直したら、バックアップと違っていました');
}
