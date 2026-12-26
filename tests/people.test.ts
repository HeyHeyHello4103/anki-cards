import { describe, expect, it } from 'vitest';
import { countPeople, groupMembers, planMerge, planSplit, selectionActions, type MemberMap, type PersonPlan } from '../src/lib/people';

// 管理 → 利用者で、同じ人の別のアカウントをまとめる（2026-12-25 本人の希望「おんなじ人が別アカウントでも入ってたりするからグループ分け俺の方でできん？」）
const base = (): MemberMap => ({
  'oda@example.com': { role: 'admin', name: '尾田', addedAt: 1 },
  'sato@example.com': { role: 'member', name: '佐藤', addedAt: 2 },
  'suzuki@example.com': { role: 'member', name: '鈴木', addedAt: 3 },
  'kenta@example.jp': { role: 'member', name: 'けんた', addedAt: 4 },
  'misaki@example.jp': { role: 'member', name: 'みさき', addedAt: 5 },
});
const applyPlan = (m: MemberMap, plan: PersonPlan): MemberMap => {
  const out: MemberMap = JSON.parse(JSON.stringify(m));
  for (const [e, v] of Object.entries(plan)) {
    if (v === null) delete out[e].person;
    else out[e].person = v;
  }
  return out;
};
let n = 0;
const ids = () => `p-test${++n}`;

describe('同じ人のアカウントをまとめる', () => {
  it('まとめていなければアカウントの数がそのまま人数、登録した順に並ぶ', () => {
    const m = base();
    expect(countPeople(m)).toBe(5);
    expect(groupMembers(m).map((g) => g[0])).toEqual(['oda@example.com', 'sato@example.com', 'suzuki@example.com', 'kenta@example.jp', 'misaki@example.jp']);
  });

  it('2つ選んでまとめると1人に数え、あとのアカウントは最初のアカウントのすぐ下に並ぶ', () => {
    let m = base();
    const plan = planMerge(m, ['kenta@example.jp', 'sato@example.com'], ids);
    expect(Object.keys(plan).sort()).toEqual(['kenta@example.jp', 'sato@example.com']);
    expect(new Set(Object.values(plan)).size).toBe(1);
    m = applyPlan(m, plan);
    expect(countPeople(m)).toBe(4);
    expect(groupMembers(m)).toEqual([['oda@example.com'], ['sato@example.com', 'kenta@example.jp'], ['suzuki@example.com'], ['misaki@example.jp']]);
  });

  it('すでにまとまっている組の1つと別のアカウントを選ぶと、組ごと1人にし、今の名前を使う', () => {
    let m = applyPlan(base(), { 'sato@example.com': 'p-a', 'kenta@example.jp': 'p-a' });
    const plan = planMerge(m, ['misaki@example.jp', 'kenta@example.jp'], ids);
    expect(plan).toEqual({ 'misaki@example.jp': 'p-a' });
    m = applyPlan(m, plan);
    expect(groupMembers(m)).toEqual([['oda@example.com'], ['sato@example.com', 'kenta@example.jp', 'misaki@example.jp'], ['suzuki@example.com']]);
  });

  it('2つの組を1人にするときは、早く登録したほうの名前にそろえる', () => {
    const m = applyPlan(base(), { 'sato@example.com': 'p-a', 'kenta@example.jp': 'p-a', 'suzuki@example.com': 'p-b', 'misaki@example.jp': 'p-b' });
    const plan = planMerge(m, ['misaki@example.jp', 'kenta@example.jp'], ids);
    expect(plan).toEqual({ 'suzuki@example.com': 'p-a', 'misaki@example.jp': 'p-a' });
    expect(countPeople(applyPlan(m, plan))).toBe(2);
  });

  it('同じ人どうしだけ・1つだけを選んでもまとめない', () => {
    const m = applyPlan(base(), { 'sato@example.com': 'p-a', 'kenta@example.jp': 'p-a' });
    expect(planMerge(m, ['sato@example.com', 'kenta@example.jp'], ids)).toEqual({});
    expect(planMerge(m, ['suzuki@example.com'], ids)).toEqual({});
    expect(selectionActions(m, ['sato@example.com', 'kenta@example.jp'])).toEqual({ merge: false, split: true });
    expect(selectionActions(m, ['suzuki@example.com'])).toEqual({ merge: false, split: false });
    expect(selectionActions(m, ['suzuki@example.com', 'kenta@example.jp'])).toEqual({ merge: true, split: true });
  });

  it('外すとそのアカウントだけで1人に戻り、組に1つしか残らなければ残ったほうも元に戻す', () => {
    let m = applyPlan(base(), { 'sato@example.com': 'p-a', 'kenta@example.jp': 'p-a', 'misaki@example.jp': 'p-a' });
    let plan = planSplit(m, ['sato@example.com']);
    expect(plan).toEqual({ 'sato@example.com': null });
    m = applyPlan(m, plan);
    expect(countPeople(m)).toBe(4);
    plan = planSplit(m, ['misaki@example.jp']);
    expect(plan).toEqual({ 'misaki@example.jp': null, 'kenta@example.jp': null });
    m = applyPlan(m, plan);
    expect(countPeople(m)).toBe(5);
    expect(Object.values(m).every((x) => !x.person)).toBe(true);
  });

  it('組の最初のアカウントを外しても、残りは同じ人のまま（まとめの名前はメールアドレスと重ならない）', () => {
    const m = applyPlan(base(), { 'sato@example.com': 'p-a', 'kenta@example.jp': 'p-a', 'misaki@example.jp': 'p-a' });
    const after = applyPlan(m, planSplit(m, ['sato@example.com']));
    expect(groupMembers(after)).toEqual([['oda@example.com'], ['sato@example.com'], ['suzuki@example.com'], ['kenta@example.jp', 'misaki@example.jp']]);
  });

  it('名簿から消えたアカウントは選んでいても数えない', () => {
    const m = base();
    expect(planMerge(m, ['gone@example.com', 'sato@example.com'], ids)).toEqual({});
    expect(selectionActions(m, ['gone@example.com', 'sato@example.com'])).toEqual({ merge: false, split: false });
  });
});
