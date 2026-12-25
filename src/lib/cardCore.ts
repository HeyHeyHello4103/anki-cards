import { DAY_MS, DAY_START_HOUR, dayKey as studyDayKey, studyDayStart } from './dates';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）で共通の、日付と記録の小さな処理（docs/DESIGN.md「暗記カードのページの共通の処理」）。
 * 前は4ページがそれぞれ同じものを書いていた（2026-12-23 のコードの点検、本人「全部直して」）。
 *
 * - 1日の区切りは朝4時（勉強ホームの今日やること・まちがいカード・共通テスト過去問演習の今日やることと同じ。src/lib/dates.ts）。
 *   前のカードのページは夜0時で区切っていたので、夜0時〜4時に解いた分の数え方がホームと違っていた（2026-12-25 から朝4時）。
 * - 復習の日（記録の due）は、その日の朝4時の時刻にする。前の記録の due は夜0時なので、読んだときに同じ日の朝4時に置き直す（alignDues）。
 *   日付は変わらない。記録は消さない。
 *
 * ページの本体（<script id="app">。ふつうの script）は window.CardCore から使う（src/lib/cardCorePage.ts。ページの index.html で bridge.ts より前に読む）。
 * ここはテストでも読むので、読んだだけでは画面に触らない。
 */

export const DAY = DAY_MS;

/** t が属する学習日の始まり（朝4時）。前のページの startOfDay（夜0時）と入れかえた */
export const startOfDay = (t: number): number => studyDayStart(t);

/** t が属する学習日の YYYY-MM-DD（ホームへの「今日の残り」の知らせなどに使う） */
export const dayKey = (t: number): string => studyDayKey(t);

/** 復習日の「月/日」 */
export const mdOf = (t: number): string => {
  const d = new Date(t);
  return d.getMonth() + 1 + '/' + d.getDate();
};

/** カードの id から決まる数（置く日をどの端末でも同じにするため） */
export const idHash = (id: string): number => {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

/** 「定着済みにする」の確認の期間：[月（1月が0）, 日, 日数] */
export type FixWindow = readonly [number, number, number];

/**
 * 「定着済みにする」（F）を押したカードの確認の日。windows のうち、now より後に始まるいちばん早い期間の中の、id で決まる日。
 * 期間の始まりは、その日の朝4時（学習日の始まり）。
 */
export function fixDue(id: string, now: number, windows: readonly FixWindow[]): number {
  const y = new Date(now).getFullYear();
  const starts: [number, number][] = [];
  for (const yy of [y, y + 1]) for (const [m, d, n] of windows) starts.push([new Date(yy, m, d, DAY_START_HOUR).getTime(), n]);
  starts.sort((a, b) => a[0] - b[0]);
  const [start, days] = starts.find(([s]) => now < s) ?? starts[starts.length - 1];
  return startOfDay(start + (idHash(id) % days) * DAY + DAY / 2);
}

type Rec = { due?: number } | null | undefined;

/** 夜0時ちょうどの時刻か（前のページが付けた復習の日） */
const atMidnight = (t: number): boolean => {
  const d = new Date(t);
  return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
};

/**
 * 前のページ（夜0時区切り）が付けた復習の日（夜0時）を、同じ日の朝4時に置き直す。何度呼んでも同じ（置き直した記録は変わらない）。
 * 「できなかった」の10分後のような、日の区切りでない時刻はそのまま。記録は消さず、due のほかは変えない。
 * 変えた記録があれば true（保存とアカウントへの送り直しに使う）。
 */
export function alignDues(srs: Record<string, Rec>): boolean {
  let changed = false;
  for (const k in srs) {
    const st = srs[k];
    if (!st || typeof st.due !== 'number' || !st.due || !atMidnight(st.due)) continue;
    const d = new Date(st.due);
    d.setHours(DAY_START_HOUR, 0, 0, 0);
    srs[k] = { ...st, due: d.getTime() };
    changed = true;
  }
  return changed;
}
