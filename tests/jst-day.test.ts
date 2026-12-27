import { afterAll, describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';
import { dayKey, nextStudyDayStart, studyDayStart } from '../src/lib/dates';

// 日の区切りと日付は、端末の時間帯（タイムゾーン）にかかわらず日本時間（2026-12-25）。
// 時間帯が世界標準時のタブレットで、昼の12:26がまだ「朝3:26」になり、今日の復習が13時まで出なかった（利用者の報告）。
// ここでは端末の時間帯を切りかえて、どの時間帯でも日本時間の端末と同じ結果になることを確かめる。
const JST = 9 * 3600000, H = 3600000, DAY = 86400000;
/** 日本時間の 2026年 m月 d日 h:mi（1〜3月は2027年） */
const at = (m: number, d: number, h = 0, mi = 0) => Date.UTC(m >= 12 ? 2026 : 2027, m - 1, d, h, mi) - JST;
const ZONES = ['Asia/Tokyo', 'UTC', 'Europe/London', 'America/Sao_Paulo', 'America/Los_Angeles', 'Pacific/Auckland'];
const TZ0 = process.env.TZ;
afterAll(() => { process.env.TZ = TZ0; });

describe.each(ZONES)('端末の時間帯が %s でも日本時間で数える', (tz) => {
  it('時間帯を切りかえられている（テストの前提）', () => {
    process.env.TZ = tz;
    const offset = -new Date(at(12, 25, 12)).getTimezoneOffset() * 60000;
    expect(offset === JST).toBe(tz === 'Asia/Tokyo');
  });

  it('学習日の始まりは日本時間の朝4時、日付も日本時間', () => {
    process.env.TZ = tz;
    expect(studyDayStart(at(12, 25, 12, 26))).toBe(at(12, 25, 4));
    expect(studyDayStart(at(12, 26, 3, 59))).toBe(at(12, 25, 4));
    expect(studyDayStart(at(12, 26, 4))).toBe(at(12, 26, 4));
    expect(nextStudyDayStart(at(12, 25, 12, 26))).toBe(at(12, 26, 4));
    expect(dayKey(at(12, 25, 12, 26))).toBe('2026-12-25');
    expect(dayKey(at(12, 26, 1))).toBe('2026-12-25');
    expect(dayKey(at(1, 1, 4))).toBe('2027-01-01');
    expect(CC.startOfDay(at(12, 25, 12, 26))).toBe(at(12, 25, 4));
    expect(CC.dayKey(at(12, 25, 12, 26))).toBe('2026-12-25');
  });

  it('復習日の表示も日本時間', () => {
    process.env.TZ = tz;
    expect(CC.mdOf(at(12, 26, 4))).toBe('12/26');
    expect(CC.mdJa(at(12, 26, 4))).toBe('12月26日');
    expect(CC.nextJa(at(12, 26, 4), at(12, 25, 12, 26))).toBe('12月26日');
    expect(CC.nextJa(at(12, 25, 12, 36), at(12, 25, 12, 26))).toBe('今日 12:36');
    expect(CC.nextJa(at(12, 26, 0, 5), at(12, 25, 23, 55))).toBe('今日 0:05');   // 朝4時までは同じ学習日
  });

  it('Fの確認の日は日本時間の朝4時（期間も日本時間）', () => {
    process.env.TZ = tz;
    const W = [[0, 4, 10], [1, 1, 20]] as const;
    for (const id of ['a', 'k330-001', 'kb-y01']) {
      const t = CC.fixDue(id, at(12, 25, 12), W);
      expect(studyDayStart(t)).toBe(t);
      expect(t >= at(1, 4, 4) && t < at(1, 14, 4)).toBe(true);
    }
    process.env.TZ = 'Asia/Tokyo';
    const jst = CC.fixDue('k330-001', at(12, 25, 12), W);
    process.env.TZ = tz;
    expect(CC.fixDue('k330-001', at(12, 25, 12), W)).toBe(jst);
  });

  it('ご友人の場合：昼の12:26に、今朝の分の復習が出る', () => {
    process.env.TZ = tz;
    const now = at(12, 25, 12, 26);
    const srs: Record<string, { due: number; iv: number; first?: number; last?: number }> = {
      utc0: { due: Date.UTC(2026, 11, 25), iv: 3, first: at(12, 10, 21), last: at(12, 22, 21) },     // 世界標準時の端末の前の版：夜0時（日本の9時）
      utc4: { due: Date.UTC(2026, 11, 25, 4), iv: 3, first: at(12, 10, 21), last: at(12, 22, 21) },  // 世界標準時の端末の12/25の版：朝4時（日本の13時）
      jst0: { due: at(12, 25), iv: 5 },                                                              // 日本時間の端末の前の版：夜0時
      later: { due: Date.UTC(2026, 11, 28, 4), iv: 6 },                                              // 先の日も同じ学習日の朝4時に
      again: { due: at(12, 25, 12, 20), iv: 0 },                                                     // できなかった（10分後）はそのまま
    };
    expect(CC.alignDues(srs)).toBe(true);
    expect(srs.utc0.due).toBe(at(12, 25, 4));
    expect(srs.utc4.due).toBe(at(12, 25, 4));
    expect(srs.jst0.due).toBe(at(12, 25, 4));
    expect(srs.later.due).toBe(at(12, 28, 4));
    expect(srs.again.due).toBe(at(12, 25, 12, 20));
    for (const k of ['utc0', 'utc4', 'jst0', 'again']) expect(srs[k].due <= now).toBe(true);
    // 昨日の夕方（日本時間）に初めて解いた分は、今日の新規に数えない
    expect(at(12, 24, 18) >= CC.startOfDay(now)).toBe(false);
    expect(CC.alignDues(srs)).toBe(false);   // 何度呼んでも同じ
  });
});

describe('alignDues は記録を消さず、復習日を遅らせない（日本時間の夜0時→朝4時だけは前からの決まり）', () => {
  it('いろいろな記録で確かめる', () => {
    process.env.TZ = 'UTC';
    let s = 42;
    const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const srs: Record<string, Record<string, unknown> | null> = {};
    for (let i = 0; i < 3000; i++) {
      const base = at(12, 1) + Math.floor(rnd() * 90) * DAY;
      const kind = Math.floor(rnd() * 5);
      const due = kind === 0 ? base : kind === 1 ? base + 4 * H : kind === 2 ? base + 9 * H : kind === 3 ? base + Math.floor(rnd() * DAY) : 0;
      srs['k' + i] = i % 97 === 0 ? null : { due, iv: Math.floor(rnd() * 3) === 0 ? 0 : 1 + Math.floor(rnd() * 30), ef: 2.5, reps: 2, lapses: 1, first: 1, last: 2, fx: i % 7 === 0 ? 1 : undefined };
    }
    const before = JSON.parse(JSON.stringify(srs)) as typeof srs;
    CC.alignDues(srs as never);
    expect(Object.keys(srs)).toEqual(Object.keys(before));
    for (const k in srs) {
      const a = before[k], b = srs[k];
      if (!a) { expect(b).toBe(a); continue; }
      const { due: da, ...ra } = a as { due: number };
      const { due: db, ...rb } = b as { due: number };
      expect(rb).toEqual(ra);                                   // due のほかは変えない
      if ((da + JST) % DAY === 0 && da) expect(db).toBe(da + 4 * H);   // 日本時間の夜0時は同じ日の朝4時
      else {
        expect(db <= da).toBe(true);                            // 遅らせない
        expect(da - db < DAY).toBe(true);                       // 早めても同じ学習日の中
        if ((a as { iv: number }).iv === 0) expect(db).toBe(da); // 10分後などはそのまま
      }
    }
    process.env.TZ = 'Asia/Tokyo';
  });
});
