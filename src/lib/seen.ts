import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { dayKey } from './dates';

/**
 * ログインした日の印（users/{uid}/home/seen に { day: 学習日, at }）。
 * 毎朝の「Claudeの案」を、前の日にログインした人に作るために使う（docs/CLAUDE-OFFER.md。本人の希望・2026-12-12）。
 * 書くのは学習日（朝4時区切り）ごとにこの端末で1回だけ。users/{uid}/** の中なので、ルールは今のまま（本人が書き、管理者は読むだけ）。
 * いっしょに users/{uid} に email・name を書く（暗記カード本体を開いたときに書くものと同じ。2026-12-12）
 */
export function markSeen(uid: string, who: { email: string; name: string }, now = Date.now()): void {
  if (!uid) return;
  const day = dayKey(now);
  const key = `seen2:${uid}`;
  try {
    if (localStorage.getItem(key) === day) return;
  } catch {
    /* 覚えられなければ毎回書く */
  }
  // users/{uid} の名前とメール（管理の学習状況の一覧と、毎朝の案の管理者向けの確認で、だれの記録か分かるように。暗記カード本体を開いたときと同じ値）
  Promise.all([
    setDoc(doc(db, 'users', uid, 'home', 'seen'), { day, at: now }),
    who.email ? setDoc(doc(db, 'users', uid), { email: who.email, name: who.name }, { merge: true }) : Promise.resolve(),
  ]).then(
    () => {
      try {
        localStorage.setItem(key, day);
      } catch {
        /* 次も書くだけ */
      }
    },
    () => {},
  );
}
