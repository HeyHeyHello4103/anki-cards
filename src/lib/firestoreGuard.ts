/**
 * firebase/firestore の代わり（vite.config.ts の alias で、このサイトのすべての import 'firebase/firestore' がここに来る）。
 * 中身は firebase/firestore のまま（@firebase/firestore をそのまま出す）で、書き込みの関数だけを包む。
 *
 * 見るだけモード（src/lib/spectate.ts。管理者が利用者の画面を見る）のときは、書き込みを何もせずに終わらせる
 * （本人の希望・2026-12-14「みている時でも利用者の操作には一切影響及ぼさないように」）。
 *   setDoc・updateDoc・deleteDoc … 何もせずに終わる
 *   addDoc                      … 何もせずに、新しい id の場所を返す（送らない）
 *   writeBatch                  … set・update・delete をためず、commit は何もせずに終わる
 *   runTransaction              … 読むのはふつうに読み、書くのは何もしない
 * 失敗にしない（失敗にすると、ページによっては「この端末に保存する」に切り替えたり、何度も送り直したりするため）。
 * ふだん（見るだけモードでないとき）は、元の関数をそのまま呼ぶ。
 */
import * as fs from '@firebase/firestore';
import { spectating } from './spectate';

export * from '@firebase/firestore';

type AnyFn = (...a: unknown[]) => unknown;
const done = () => Promise.resolve();

export const setDoc = ((...a: unknown[]) => (spectating() ? done() : (fs.setDoc as AnyFn)(...a))) as unknown as typeof fs.setDoc;

export const updateDoc = ((...a: unknown[]) => (spectating() ? done() : (fs.updateDoc as AnyFn)(...a))) as unknown as typeof fs.updateDoc;

export const deleteDoc = ((...a: unknown[]) => (spectating() ? done() : (fs.deleteDoc as AnyFn)(...a))) as unknown as typeof fs.deleteDoc;

export const addDoc = ((ref: fs.CollectionReference, data: unknown) =>
  spectating() ? Promise.resolve(fs.doc(ref)) : fs.addDoc(ref, data as fs.WithFieldValue<fs.DocumentData>)) as unknown as typeof fs.addDoc;

export const writeBatch = ((firestore: fs.Firestore) => {
  if (!spectating()) return fs.writeBatch(firestore);
  const b = {
    set: () => b,
    update: () => b,
    delete: () => b,
    commit: done,
  };
  return b;
}) as unknown as typeof fs.writeBatch;

export const runTransaction = (<T>(
  firestore: fs.Firestore,
  update: (tx: fs.Transaction) => Promise<T>,
  options?: fs.TransactionOptions,
): Promise<T> => {
  if (!spectating()) return fs.runTransaction(firestore, update, options);
  const tx = {
    get: (ref: fs.DocumentReference) => fs.getDoc(ref),
    set: () => tx,
    update: () => tx,
    delete: () => tx,
  };
  return Promise.resolve().then(() => update(tx as unknown as fs.Transaction));
}) as typeof fs.runTransaction;
