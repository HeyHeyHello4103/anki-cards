import { describe, expect, it } from 'vitest';
import { lastAt, todayCounts, whenLabel } from '../src/lib/activity';

const at = (y: number, m: number, d: number, h: number, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

describe('学習状況のだれがいつ使ったか', () => {
  const now = at(2026, 12, 12, 15, 0);

  it('今日・昨日は時刻つき、それより前は日数', () => {
    expect(whenLabel(at(2026, 12, 12, 9, 5), now)).toBe('今日 09:05');
    expect(whenLabel(at(2026, 12, 11, 21, 40), now)).toBe('昨日 21:40');
    expect(whenLabel(at(2026, 12, 9, 10), now)).toBe('3日前');
    expect(whenLabel(0, now)).toBe('—');
  });

  it('朝4時より前は前の日として数える', () => {
    expect(whenLabel(at(2026, 12, 12, 3, 30), now)).toBe('昨日 03:30');
  });

  it('今日使った人をホーム・共テ演習・共テ演習だけに分けて数える', () => {
    const list = [
      { homeAt: at(2026, 12, 12, 11), kyotsuAt: at(2026, 12, 12, 12) },
      { homeAt: 0, kyotsuAt: at(2026, 12, 12, 13) },
      { homeAt: at(2026, 12, 12, 8), kyotsuAt: 0 },
      { homeAt: 0, kyotsuAt: at(2026, 12, 10, 13) },
      { homeAt: 0, kyotsuAt: 0 },
    ];
    expect(todayCounts(list, now)).toEqual({ any: 3, home: 2, kyotsu: 2, kyotsuOnly: 1 });
  });

  it('並べる順は新しく使った方の時刻', () => {
    expect(lastAt({ homeAt: 5, kyotsuAt: 9 })).toBe(9);
    expect(lastAt({ homeAt: 7, kyotsuAt: 0 })).toBe(7);
  });
});
