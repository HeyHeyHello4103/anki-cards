import { doc, getDoc, setDoc } from 'firebase/firestore';
import { daysUntil, parseYmd, ymd } from './dates';
import { db } from './firebase';

/**
 * 勉強ホームの上に出す「〇〇まで あと n日」の、自分で足す目標（本人の希望・2026-12-11「共通テスト以外にも日数表示付ける機能が欲しい。
 * 自分でなんか目標にしているやつとかも含めて」）。共通テストの日数は src/pages/Portal.tsx の KYOTSU_DATE のまま。
 *
 * - 自分の画面だけに効く。ホームの日数の列の「＋」で足し、目標の札を押すと名前・日付の変更と削除（src/components/Countdowns.tsx）。
 * - 並びは日付の近い順（同じ日は名前の順）。並べ替えはしない。
 * - 日の数え方は共通テストと同じ（朝4時の区切り。src/lib/dates.ts の daysUntil）。当日は「今日は〇〇」、過ぎた目標はホームに出さない
 *   （「＋」の一覧には残るので、そこで消せる）。
 * - アカウントに保存する：Firestore の users/{uid}/home/goals（本人が読み書き、管理者は読むだけ。firestore.rules の users/{uid}/** のまま）。
 *   この端末にも写しを置き（localStorage の anki-home-goals:{uid}）、ホームはそれですぐ出す。アカウントのほうが新しければ出し直す。
 *   置き方は入口の並び（src/lib/homeLayout.ts）と同じ。
 * キーの名前と形（goals・id・name・date・at）を変えると、保存した目標が読めなくなるので変えない。
 */

export type Goal = { id: string; name: string; date: string };
export type HomeGoals = { goals: Goal[]; at: number };

export const EMPTY_GOALS: HomeGoals = { goals: [], at: 0 };
/** 名前の長さの上限 */
export const GOAL_NAME_MAX = 30;
/** 足せる目標の数の上限 */
export const GOALS_MAX = 20;

const lsKey = (uid: string) => 'anki-home-goals:' + uid;
const ref = (uid: string) => doc(db, 'users', uid, 'home', 'goals');

/** YYYY-MM-DD で、実在する日付か */
export function isGoalDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
}

/** 日付の近い順（同じ日は名前の順） */
export function sortGoals(goals: Goal[]): Goal[] {
  return goals.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name, 'ja')));
}

/** 保存した形を読む（形が違うものは捨てる） */
export function parseGoals(raw: unknown): HomeGoals {
  if (!raw || typeof raw !== 'object') return EMPTY_GOALS;
  const r = raw as Partial<Record<keyof HomeGoals, unknown>>;
  const seen = new Set<string>();
  const goals: Goal[] = [];
  if (Array.isArray(r.goals)) {
    for (const g of r.goals) {
      if (!g || typeof g !== 'object') continue;
      const { id, name, date } = g as Record<string, unknown>;
      const n = typeof name === 'string' ? name.trim().slice(0, GOAL_NAME_MAX) : '';
      if (typeof id !== 'string' || !id || seen.has(id) || !n || !isGoalDate(date)) continue;
      seen.add(id);
      goals.push({ id, name: n, date });
      if (goals.length >= GOALS_MAX) break;
    }
  }
  return { goals: sortGoals(goals), at: typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : 0 };
}

/** ホームに出す目標：今日（学習日）かそれより先のものを、日付の近い順に。days は残りの日数（当日は 0） */
export function shownGoals(goals: Goal[], now: number): (Goal & { days: number })[] {
  return sortGoals(goals)
    .map((g) => ({ ...g, days: daysUntil(g.date, now) }))
    .filter((g) => g.days >= 0);
}

/** 入力を確かめる。よければ null、だめなら一言 */
export function goalError(name: string, date: string): string | null {
  if (!name.trim()) return '名前を入れてください';
  if (!isGoalDate(date)) return '日付を選んでください';
  return null;
}

/** 目標を足す（上限を超えるときはそのまま） */
export function addGoal(goals: Goal[], name: string, date: string, id: string): Goal[] {
  if (goals.length >= GOALS_MAX || goalError(name, date)) return goals;
  return sortGoals([...goals, { id, name: name.trim().slice(0, GOAL_NAME_MAX), date }]);
}

/** 目標の名前と日付を変える */
export function updateGoal(goals: Goal[], id: string, name: string, date: string): Goal[] {
  if (goalError(name, date)) return goals;
  return sortGoals(goals.map((g) => (g.id === id ? { id, name: name.trim().slice(0, GOAL_NAME_MAX), date } : g)));
}

/** 目標を消す */
export function removeGoal(goals: Goal[], id: string): Goal[] {
  return goals.filter((g) => g.id !== id);
}

/** 新しい目標の id */
export function newGoalId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** この端末に置いた写し */
export function readLocalGoals(uid: string): HomeGoals {
  try {
    return parseGoals(JSON.parse(localStorage.getItem(lsKey(uid)) || 'null'));
  } catch {
    return EMPTY_GOALS;
  }
}

function writeLocal(uid: string, v: HomeGoals) {
  try {
    localStorage.setItem(lsKey(uid), JSON.stringify(v));
  } catch {
    // 端末に置けなくても、アカウントには保存する
  }
}

/**
 * アカウントと合わせる。アカウントのほうが新しければこの端末の写しを書き換えて返す。
 * この端末のほうが新しければ（電波がない・ログインの確認前に変えた分）アカウントに送り、null を返す
 */
export async function syncGoals(uid: string, local: HomeGoals): Promise<HomeGoals | null> {
  const s = await getDoc(ref(uid));
  const remote = s.exists() ? parseGoals(s.data()) : EMPTY_GOALS;
  // 読んでいる間に変えていたら、そちらが最新（もうアカウントにも送っている）。古い内容に戻さない
  if (readLocalGoals(uid).at > local.at) return null;
  if (remote.at > local.at) {
    writeLocal(uid, remote);
    return remote;
  }
  if (local.at > remote.at) await setDoc(ref(uid), local);
  return null;
}

/** 目標を保存する（この端末とアカウント。電波がなければ、つながったときに送られる） */
export async function saveGoals(uid: string, goals: Goal[]): Promise<HomeGoals> {
  const v: HomeGoals = { goals: sortGoals(goals), at: Date.now() };
  writeLocal(uid, v);
  await setDoc(ref(uid), v);
  return v;
}
