import { collection, collectionGroup, documentId, getDocsFromServer, limit, orderBy, query, startAfter, type CollectionReference, type QuerySnapshot } from 'firebase/firestore';
import { db } from './firebase';
import type { Data, Docs, Person, Reader } from './recordBackup';

/** 1回に読む文書の数（手書きは1つで最大 約1MB あるので、一度に全部は読まない） */
const PAGE = 60;

/** 1つの場所を、端末の控えではなくサーバーから全部読む */
async function readAll(col: CollectionReference): Promise<Docs> {
  const out: Docs = {};
  let last: string | null = null;
  for (;;) {
    const by = orderBy(documentId());
    const q: QuerySnapshot = await getDocsFromServer(last === null ? query(col, by, limit(PAGE)) : query(col, by, startAfter(last), limit(PAGE)));
    for (const d of q.docs) out[d.id] = d.data() as Data;
    if (q.docs.length < PAGE) return out;
    last = q.docs[q.docs.length - 1].id;
  }
}

/** 全員分の記録を Firestore から読む（管理者だけ読める。firestore.rules）。読むだけで、書く関数はここで使わない */
export const firestoreReader: Reader = {
  people: async () => {
    const [users, members, kyotsu] = await Promise.all([
      getDocsFromServer(collection(db, 'users')),
      getDocsFromServer(collection(db, 'members')),
      // users/{uid} の文書がない人（共通テスト過去問演習だけを使った人）も入れる
      getDocsFromServer(collectionGroup(db, 'kakomon_home')),
    ]);
    const names = new Map(members.docs.map((d) => [d.id, String(d.data().name ?? '')]));
    const out = new Map<string, Person>();
    users.forEach((d) => {
      const u = d.data() as Data;
      const email = String(u.email ?? '').toLowerCase();
      out.set(d.id, { uid: d.id, name: names.get(email) || String(u.name ?? ''), email, user: u });
    });
    kyotsu.forEach((d) => {
      const u = d.ref.parent.parent;
      if (u && u.parent.id === 'users' && !out.has(u.id)) out.set(u.id, { uid: u.id, name: '', email: '', user: null });
    });
    return [...out.values()].sort((a, b) => (a.uid < b.uid ? -1 : 1));
  },
  docs: (uid, sub) => readAll(collection(db, 'users', uid, sub)),
  site: (col) => readAll(collection(db, col)),
};
