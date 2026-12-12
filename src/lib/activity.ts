import { dayKey, formatRelative } from './dates';

/**
 * 管理 → 学習状況 の「だれがいつ使ったか」（2026-12-12。本人の希望「共通テスト演習のみの人も含めて一覧で」）。
 * homeAt は勉強ホームを開いた時刻（users/{uid}/home/seen の at。学習日ごとに最初の1回だけ書かれる）、
 * kyotsuAt は共通テスト過去問演習が最後に記録を書いた時刻（users/{uid}/kakomon_home/sum の at。開いたときと解いたときに書かれる）。
 * どちらも読むだけで、ここでは何も書かない。
 */
export type Activity = { homeAt: number; kyotsuAt: number };

const pad = (n: number) => String(n).padStart(2, '0');

/** 「今日 13:05」「昨日 21:40」「3日前」。時刻は見ている端末の時計で出す */
export function whenLabel(ts: number, now: number): string {
  if (!ts) return '—';
  const rel = formatRelative(ts, now);
  if (rel !== '今日' && rel !== '昨日') return rel;
  const d = new Date(ts);
  return `${rel} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const lastAt = (a: Activity) => Math.max(a.homeAt || 0, a.kyotsuAt || 0);

export const usedOn = (ts: number, day: string) => ts > 0 && dayKey(ts) === day;

/** 今日（学習日）に使った人の数と、ホーム・共通テスト過去問演習の内訳 */
export function todayCounts(list: Activity[], now: number) {
  const day = dayKey(now);
  let any = 0;
  let home = 0;
  let kyotsu = 0;
  let kyotsuOnly = 0;
  for (const a of list) {
    const h = usedOn(a.homeAt, day);
    const k = usedOn(a.kyotsuAt, day);
    if (h || k) any++;
    if (h) home++;
    if (k) kyotsu++;
    if (k && !h) kyotsuOnly++;
  }
  return { any, home, kyotsu, kyotsuOnly };
}
