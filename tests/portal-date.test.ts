import { describe, expect, it } from 'vitest';
import { daysUntil, formatDayJa } from '../src/lib/dates';

// 勉強ホームの「共通テストまで◯日」（src/pages/Portal.tsx の KYOTSU_DATE）
describe('共通テストまでの日数', () => {
  it('2026-12-04 の夜は、2027-01-16 まであと43日', () => {
    expect(daysUntil('2027-01-16', new Date(2026, 11, 4, 23, 30).getTime())).toBe(43);
  });
  it('日付は「1月16日（土）」', () => {
    expect(formatDayJa('2027-01-16')).toBe('1月16日（土）');
  });
});
