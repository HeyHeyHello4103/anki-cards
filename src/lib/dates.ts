/** 夜遅くの学習を前日分として数えるため、1日の区切りを午前4時にする */
export const DAY_START_HOUR = 4;
export const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * 日の区切りと「今日」は、端末の時間帯（タイムゾーン）にかかわらず日本時間で数える。
 * 前は端末の時刻で数えていたので、時間帯が日本時間でない端末（例：世界標準時のタブレット）では
 * 昼の12時台がまだ「朝4時より前」で、今日の復習が13時まで出なかった（2026-12-25、利用者の報告）。
 * 日本には夏時間がないので、日本時間の端末では前とまったく同じ結果になる。
 */
export const JST_OFFSET_MS = 9 * 3_600_000;
const DAY_SHIFT_MS = JST_OFFSET_MS - DAY_START_HOUR * 3_600_000;

/** 時刻 t の日本時間の年・月（1月が0）・日・時・分・秒・ミリ秒 */
export function jstParts(t: number): { y: number; m: number; d: number; h: number; mi: number; s: number; ms: number } {
  const d = new Date(t + JST_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds() };
}

/** 日本時間の y年 m月（1月が0） d日 h時 mi分 の時刻 */
export function jstTime(y: number, m: number, d: number, h = 0, mi = 0): number {
  return Date.UTC(y, m, d, h, mi) - JST_OFFSET_MS;
}

/** 時刻 t の日本時間の日付（YYYY-MM-DD） */
export function jstYmd(t: number): string {
  const p = jstParts(t);
  return `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
}

/** now が属する「学習日」の開始時刻（日本時間の朝4時） */
export function studyDayStart(now: number): number {
  return Math.floor((now + DAY_SHIFT_MS) / DAY_MS) * DAY_MS - DAY_SHIFT_MS;
}

export function nextStudyDayStart(now: number): number {
  return studyDayStart(now) + DAY_MS;
}

/** 学習日を YYYY-MM-DD で表す（日本時間） */
export function dayKey(now: number): string {
  return jstYmd(studyDayStart(now));
}

export function addDays(key: string, n: number): string {
  const d = parseYmd(key);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** 今日（学習日）から date までの日数。当日なら 0 */
export function daysUntil(date: string, now: number): number {
  return Math.round((parseYmd(date).getTime() - parseYmd(dayKey(now)).getTime()) / DAY_MS);
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

export function formatDayJa(key: string): string {
  const d = parseYmd(key);
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEKDAYS[d.getDay()]}）`;
}

export function formatRelative(ts: number | undefined, now: number): string {
  if (!ts) return '未学習';
  const days = Math.round((parseYmd(dayKey(now)).getTime() - parseYmd(dayKey(ts)).getTime()) / DAY_MS);
  if (days <= 0) return '今日';
  if (days === 1) return '昨日';
  return `${days}日前`;
}
