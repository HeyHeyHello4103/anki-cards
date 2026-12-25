import type { DayList, KyotsuSum } from '../today/logic';
import type { KSet } from '../kakoset/logic';
import { addDays } from './dates';

/**
 * 管理 → 学習状況で、利用者の名前を押すと出る詳しい中身（本人の希望・2026-12-12）。読むだけで書かない。
 * - 今日やること：その人の勉強ホームが最後に保存した行の写し（snap：名前・済み・目安）。写しがなければ項目の名前だけ
 * - 共通テスト過去問演習：その人のページが書くまとめ（kakomon_home/sum）の、今日解いた回と、科目ごとの解いた回・途中の回
 * - 過去問セット：セットごとの記録の回数と最後の日
 * - 数（listStats・offerCount）：今日やることの数・直近7日でリストを作った日・今日の Claude の案の数
 *   （前は学習状況の一覧で全員分を読んでいた。2026-12-22 から名前を押したときだけ読む）
 */

export type DetailRow = { label: string; done: boolean | null; mins?: number };
export type DayDetail = { day: string; rows: DetailRow[]; done: number; total: number; at: number };

export function dayDetail(day: string, list: DayList): DayDetail {
  let rows: DetailRow[];
  if (list.snap.length) rows = list.snap.map((r) => ({ label: r.l, done: r.d, ...(r.m ? { mins: r.m } : {}) }));
  else
    rows = list.items.map((e) => ({
      label: e.k === 'free' ? e.t : e.label,
      done: e.k === 'free' ? e.done : null,
    }));
  const known = rows.filter((r) => r.done !== null);
  return { day, rows, done: known.filter((r) => r.done).length, total: rows.length, at: list.at };
}

export type KySubjDetail = { name: string; done: string[]; part: string[] };
export type KyDetail = { today: string[]; subjects: KySubjDetail[] };

export function kyotsuDetail(sum: KyotsuSum | null, today: string): KyDetail {
  if (!sum) return { today: [], subjects: [] };
  const isToday = sum.day === today;
  const todayRows = isToday ? sum.items.filter((it) => it.t > 0).map((it) => `${it.l}（今日 ${it.t}${it.u}${it.n ? ` ／ ${it.n}${it.u}` : ''}）`) : [];
  const subjects: KySubjDetail[] = [];
  for (const s of sum.subj) {
    const mine = sum.items.filter((it) => it.s === s.s && it.g !== 'r');
    const done = mine.filter((it) => it.w === 2).map((it) => it.l);
    const part = mine.filter((it) => it.w === 1).map((it) => it.l);
    if (done.length || part.length) subjects.push({ name: s.n, done, part });
  }
  return { today: todayRows, subjects };
}

export type KakoDetail = { name: string; count: number; last: string };

export function kakoDetail(sets: KSet[]): KakoDetail[] {
  return sets
    .map((s) => {
      let count = 0;
      let last = '';
      for (const list of Object.values(s.rec)) {
        for (const a of Array.isArray(list) ? list : []) {
          count++;
          if (typeof a?.d === 'string' && a.d > last) last = a.d;
        }
      }
      return { name: s.name, count, last };
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name, 'ja'));
}

/** "2026-12-11" → "12/11（木）" */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return day;
  const w = '日月火水木金土'[new Date(y, m - 1, d).getDay()];
  return `${m}/${d}（${w}）`;
}

/**
 * 今日やること（本人がリストに入れた数。users/{uid}/today/{学習日} の items の数）と、直近7日（今日を含む）でリストを作った日の数。
 * days は [学習日, 文書の中身]。毎朝の案は本人が「決める」まで items に入らないので、ここには数えない
 */
export function listStats(days: [string, { items?: unknown }][], today: string): { todayItems: number; listDays: number } {
  const from = addDays(today, -6);
  let todayItems = 0;
  let listDays = 0;
  for (const [day, data] of days) {
    if (day < from || day > today) continue;
    const n = Array.isArray(data.items) ? data.items.length : 0;
    if (n > 0) listDays++;
    if (day === today) todayItems = n;
  }
  return { todayItems, listDays };
}

/** 毎朝の Claude が今日の分として届けた案の数（users/{uid}/inbox/{合言葉}。今日の日付のものだけ） */
export function offerCount(box: { day?: unknown; items?: unknown } | null | undefined, today: string): number {
  return box && box.day === today && Array.isArray(box.items) ? box.items.length : 0;
}
