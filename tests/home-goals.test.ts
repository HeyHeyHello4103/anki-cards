import { describe, expect, it } from 'vitest';
import {
  addGoal,
  EMPTY_GOALS,
  goalError,
  GOAL_NAME_MAX,
  GOALS_MAX,
  isGoalDate,
  parseGoals,
  removeGoal,
  shownGoals,
  updateGoal,
  type Goal,
} from '../src/lib/homeGoals';

// 勉強ホームの上に出す、自分で足す目標までの日数（src/lib/homeGoals.ts・src/components/Countdowns.tsx）
const g = (id: string, name: string, date: string): Goal => ({ id, name, date });
// 2026-12-11 の夜（学習日は 12-11）
const NIGHT = new Date(2026, 11, 11, 23, 30).getTime();
// 2026-12-12 の午前2時（朝4時の区切りの前なので、学習日はまだ 12-11）
const EARLY = new Date(2026, 11, 12, 2, 0).getTime();

describe('勉強ホーム：自分で足す目標', () => {
  it('実在する YYYY-MM-DD だけを日付とみなす', () => {
    expect(isGoalDate('2027-02-25')).toBe(true);
    expect(isGoalDate('2027-02-30')).toBe(false);
    expect(isGoalDate('2027/02/25')).toBe(false);
    expect(isGoalDate('')).toBe(false);
  });

  it('保存した形を読む：形が違うもの・同じ id は捨て、日付の近い順に並べる', () => {
    const v = parseGoals({
      goals: [
        g('b', '東大二次', '2027-02-25'),
        g('a', '校内プレ模試', '2026-12-14'),
        { id: 'c', name: '', date: '2027-01-01' },
        { id: 'd', name: 'x', date: 'あした' },
        g('a', '同じid', '2027-03-01'),
        'ちがう形',
      ],
      at: 5,
    });
    expect(v.goals.map((x) => x.id)).toEqual(['a', 'b']);
    expect(v.at).toBe(5);
    expect(parseGoals(null)).toEqual(EMPTY_GOALS);
    expect(parseGoals({ goals: [g('a', 'あ'.repeat(40), '2027-01-01')] }).goals[0].name).toHaveLength(GOAL_NAME_MAX);
  });

  it('数え方は共通テストと同じ（朝4時の区切り）。当日は 0、過ぎた目標は出さない', () => {
    const goals = [g('b', '東大二次', '2027-02-25'), g('a', '校内プレ模試', '2026-12-14'), g('z', '終わった', '2026-12-10'), g('t', '今日', '2026-12-11')];
    expect(shownGoals(goals, NIGHT).map((x) => [x.name, x.days])).toEqual([
      ['今日', 0],
      ['校内プレ模試', 3],
      ['東大二次', 76],
    ]);
    expect(shownGoals(goals, EARLY).map((x) => x.days)).toEqual([0, 3, 76]);
  });

  it('足す・変える・消す', () => {
    let list = addGoal([], '東大二次', '2027-02-25', 'b');
    list = addGoal(list, '  校内プレ模試 ', '2026-12-14', 'a');
    expect(list.map((x) => x.name)).toEqual(['校内プレ模試', '東大二次']);
    list = updateGoal(list, 'a', '英検1級', '2027-03-01');
    expect(list.map((x) => x.name)).toEqual(['東大二次', '英検1級']);
    expect(removeGoal(list, 'b').map((x) => x.id)).toEqual(['a']);
    // 名前が空・日付がない・上限を超えるときは変えない
    expect(addGoal(list, ' ', '2027-01-01', 'c')).toBe(list);
    expect(updateGoal(list, 'a', '名前', '')).toBe(list);
    const full = Array.from({ length: GOALS_MAX }, (_, i) => g('id' + i, '目標' + i, '2027-01-01'));
    expect(addGoal(full, 'もう1つ', '2027-01-02', 'x')).toBe(full);
  });

  it('入力の確かめは日本語の一言', () => {
    expect(goalError('', '2027-01-01')).toBe('名前を入れてください');
    expect(goalError('東大二次', '')).toBe('日付を選んでください');
    expect(goalError('東大二次', '2027-02-25')).toBeNull();
  });
});
