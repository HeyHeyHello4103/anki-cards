import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { dayKey } from './dates';

/**
 * ログインした日の印（users/{uid}/home/seen に { day: 学習日, at }）。
 * 毎朝の「Claudeの案」を、前の日にログインした人に作るために使う（docs/CLAUDE-OFFER.md。本人の希望・2026-12-12）。
 * 書くのは学習日（朝4時区切り）ごとにこの端末で1回だけ。users/{uid}/** の中なので、ルールは今のまま（本人が書き、管理者は読むだけ）
 */
export function markSeen(uid: string, now = Date.now()): void {
  if (!uid) return;
  const day = dayKey(now);
  const key = `seen:${uid}`;
  try {
    if (localStorage.getItem(key) === day) return;
  } catch {
    /* 覚えられなければ毎回書く */
  }
  setDoc(doc(db, 'users', uid, 'home', 'seen'), { day, at: now }).then(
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
