import type { DayList, KyotsuSum } from '../today/logic';
import type { KSet } from '../kakoset/logic';

/**
 * 管理 → 学習状況で、利用者の名前を押すと出る詳しい中身（本人の希望・2026-12-12）。読むだけで書かない。
 * - 今日やること：その人の勉強ホームが最後に保存した行の写し（snap：名前・済み・目安）。写しがなければ項目の名前だけ
 * - 共通テスト過去問演習：その人のページが書くまとめ（kakomon_home/sum）の、今日解いた回と、科目ごとの解いた回・途中の回
 * - 過去問セット：セットごとの記録の回数と最後の日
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
