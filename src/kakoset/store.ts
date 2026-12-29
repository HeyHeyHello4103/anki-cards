import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  FieldPath,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Attempt, Cond, KSet } from './logic';
import { IMPORT_FULL, type SubjectPlan } from './importRecs';

/**
 * 過去問セットの保存先：Firestore の users/{uid}/kakoset/{セットの id}（本人が読み書き、管理者は読むだけ。firestore.rules の users/{uid}/** のまま）。
 * 1つのセットを1つのドキュメントにまとめる（名前・満点・条件・問題の一覧・記録・「もう一度解く」の印）。
 * 端末にも保存されるので（src/lib/firebase.ts の persistentLocalCache）、電波がなくても記録でき、つながったら送られる。
 * 共通テスト過去問演習の記録（users/{uid}/kakomon_*）とは別の場所。名前や形を変えると記録が読めなくなるので変えない。
 */
const COL = 'kakoset';
const col = (uid: string) => collection(db, 'users', uid, COL);
const ref = (uid: string, id: string) => doc(db, 'users', uid, COL, id);

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** 文字 → 文字の表（類題 → 元の大問の ruiFrom）。文字でない値は落とす */
function strMap(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

/** 保存した形を読む（足りないところは空にする） */
export function readSet(id: string, d: DocumentData): KSet {
  const c = (d.cond ?? {}) as Partial<Cond>;
  return {
    id,
    name: typeof d.name === 'string' ? d.name : '（名前なし）',
    full: typeof d.full === 'number' && d.full > 0 ? d.full : 20,
    cond: { u: arr<string>(c.u), s: c.s ?? '', y0: c.y0 ?? 0, y1: c.y1 ?? 9999, n: arr<number>(c.n), kw: c.kw ?? '' },
    ids: arr<string>(d.ids),
    skip: arr<string>(d.skip),
    rec: d.rec && typeof d.rec === 'object' ? (d.rec as Record<string, Attempt[]>) : {},
    redo: arr<string>(d.redo),
    ruiFrom: strMap(d.ruiFrom),
    cut: d.cut && typeof d.cut === 'object' ? Object.fromEntries(Object.entries(d.cut as Record<string, unknown>).map(([k, v]) => [k, arr<unknown>(v).filter((n): n is number => typeof n === 'number')])) : {},
    createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
  };
}

export function watchSets(uid: string, cb: (sets: KSet[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    col(uid),
    (snap) => cb(snap.docs.map((d) => readSet(d.id, d.data())).sort((a, b) => b.updatedAt - a.updatedAt)),
    onError,
  );
}

export function watchSet(uid: string, id: string, cb: (set: KSet | null) => void, onError: (e: Error) => void) {
  return onSnapshot(ref(uid, id), (d) => cb(d.exists() ? readSet(d.id, d.data()) : null), onError);
}

/**
 * セットを作る。id はすぐに返す（書き込みの完了は待たない：電波がなくても端末に保存され、画面にもすぐ出る。つながったら送られる）。
 * done はサーバーに届いたら終わる（失敗したときに知らせるため）
 */
export function createSet(
  uid: string,
  s: Omit<KSet, 'id' | 'createdAt' | 'updatedAt' | 'rec' | 'redo' | 'ruiFrom'>,
): { id: string; done: Promise<void> } {
  const now = Date.now();
  const r = doc(col(uid));
  return { id: r.id, done: setDoc(r, { ...s, rec: {}, redo: [], createdAt: now, updatedAt: now, v: 1 }) };
}

/** 名前・満点を直す */
export function renameSet(uid: string, id: string, name: string, full: number) {
  return updateDoc(ref(uid, id), { name, full, updatedAt: Date.now() });
}

/** 1題の記録を1回分足す。別の端末で足した分を消さないように、一覧の後ろに足すだけにする（同じ中身の記録があるときは足せないので、置きかえる） */
export function addAttempt(uid: string, id: string, pid: string, list: Attempt[], a: Attempt, from?: string) {
  const key = (x: Attempt) => JSON.stringify([x.p, x.d, x.t, x.m, x.q ? Object.entries(x.q).sort() : null]);
  if (list.some((x) => key(x) === key(a))) return saveAttempts(uid, id, pid, [...list, a], from);
  const more: unknown[] = from ? [new FieldPath('ruiFrom', pid), from] : [];
  return updateDoc(ref(uid, id), new FieldPath('rec', pid), arrayUnion(a), 'updatedAt', Date.now(), ...more);
}

/**
 * 1題の記録をまるごと置きかえる（直す・消す）。cut を渡したら、消した記録の番号も同じ書き込みで覚える（logic.ts の inkNo）。from を渡したら、その問題をどの大問の類題として解いたか（ruiFrom）も
 * 同じ書き込みで覚える（logic.ts の ruiHomes）
 */
export function saveAttempts(uid: string, id: string, pid: string, list: Attempt[], from?: string, cut?: number) {
  const more: unknown[] = [...(from ? [new FieldPath('ruiFrom', pid), from] : []), ...(cut ? [new FieldPath('cut', pid), arrayUnion(cut)] : [])];
  return updateDoc(ref(uid, id), new FieldPath('rec', pid), list, 'updatedAt', Date.now(), ...more);
}

/**
 * 前からの記録で、どの大問の類題か覚えていない類題に、推した大問（logic.ts の unsavedRuiFrom）を書く。
 * 中身は変わらない書き足しなので updatedAt は変えない（一覧の並びが、開いただけで変わらないように）
 */
export function saveRuiFrom(uid: string, id: string, m: Record<string, string>) {
  const pairs = Object.entries(m);
  if (!pairs.length) return Promise.resolve();
  const [[k, v], ...rest] = pairs;
  return updateDoc(ref(uid, id), new FieldPath('ruiFrom', k), v, ...rest.flatMap(([k2, v2]) => [new FieldPath('ruiFrom', k2), v2]));
}

export function setRedo(uid: string, id: string, pid: string, on: boolean) {
  return updateDoc(ref(uid, id), { redo: on ? arrayUnion(pid) : arrayRemove(pid), updatedAt: Date.now() });
}

/**
 * 問題を足す（類題・新しく増えた問題・あとから追加）。cond を渡したら作ったときの条件も広げ、name を渡したら名前も変える（「追加」で使う）。
 * skip は、広がった条件に合うが選ばなかった問題（logic.ts の skipAfterAdd）。同じ書き込みで「入れない」と覚える
 */
export function addToSet(uid: string, id: string, pids: string[], cond?: Cond, name?: string, skip: string[] = []) {
  const b = writeBatch(db);
  b.update(ref(uid, id), {
    ids: arrayUnion(...pids),
    skip: arrayRemove(...pids),
    ...(cond ? { cond } : {}),
    ...(name ? { name } : {}),
    updatedAt: Date.now(),
  });
  if (skip.length) b.update(ref(uid, id), { skip: arrayUnion(...skip) });
  return b.commit();
}

/** 新しく増えた問題を、今は入れない */
export function skipNew(uid: string, id: string, pids: string[]) {
  return updateDoc(ref(uid, id), { skip: arrayUnion(...pids), updatedAt: Date.now() });
}

export function deleteSet(uid: string, id: string) {
  return deleteDoc(ref(uid, id));
}

/**
 * 記録の取り込み（#/sets/import。importRecs.ts の planImport の1科目分）。前のセットがなければ記録ごと新しく作り、
 * あれば問題を足して、変わる問題の記録をまとめて置きかえる（1回の書き込み）。作ったセットの id を返す
 */
export function importSubject(uid: string, p: SubjectPlan): { id: string; done: Promise<void> } {
  const now = Date.now();
  if (!p.set) {
    const r = doc(col(uid));
    const body = { name: p.name, full: IMPORT_FULL, cond: p.cond, ids: p.addIds, skip: [], rec: p.rec, redo: [], createdAt: now, updatedAt: now, v: 1 };
    return { id: r.id, done: setDoc(r, body) };
  }
  const more: unknown[] = ['cond', p.cond];
  if (p.addIds.length) more.push('ids', arrayUnion(...p.addIds), 'skip', arrayRemove(...p.addIds));
  for (const [pid, list] of Object.entries(p.rec)) more.push(new FieldPath('rec', pid), list);
  return { id: p.set.id, done: updateDoc(ref(uid, p.set.id), 'updatedAt', now, ...more) };
}
