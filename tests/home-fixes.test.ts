import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 2026-12-29 の点検で見つけた不具合の直し（過去問セット・入口の並び・目標・画面の切り替えなど）
const store = new Map<string, unknown>();
let gate: Promise<void> = Promise.resolve();
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_: unknown, ...p: string[]) => p.join('/'),
  getDoc: async (k: string) => {
    const v = store.get(k);
    await gate;
    return { exists: () => v !== undefined, data: () => v };
  },
  setDoc: async (k: string, v: unknown) => void store.set(k, v),
}));

import { inkNo, newMatches, mergeCond, skipAfterAdd, today, type Item, type KSet } from '../src/kakoset/logic';

const item = (y: number, n = 1): Item => ({ id: `${y}-${n}`, u: '東大', s: '物理', y, n, lab: `第${n}問`, t: '', an: false, sol: false, b: null });

describe('過去問セット：記録を消したあとの書き込み（B1）', () => {
  it('消した記録の番号を飛ばして数える', () => {
    expect([0, 1, 2].map((i) => inkNo(undefined, i))).toEqual([1, 2, 3]);
    // 3回のうち1回目を消す：残りの2件は、前の2回目・3回目の書き込みのまま
    expect([0, 1].map((i) => inkNo([1], i))).toEqual([2, 3]);
    // 最後の3回目を消したあとの新しい記録は4番（消した3回目の書き込みを出さない）
    expect(inkNo([3], 2)).toBe(4);
    expect([0, 1].map((i) => inkNo([3, 1], i))).toEqual([2, 4]);
  });
  it('続けて消しても、番号は元の回のまま', () => {
    let cut: number[] = [];
    let left = [1, 2, 3, 4, 5];
    for (const i of [1, 0, 2]) {
      cut = [...cut, inkNo(cut, i)];
      left = left.filter((_, j) => j !== i);
      expect(left.map((_, j) => inkNo(cut, j))).toEqual(left);
    }
  });
});

describe('過去問セット：離れた年度を足したとき（B5）', () => {
  const items = [2010, 2015, 2020, 2021].map((y) => item(y));
  const set: KSet = {
    id: 's', name: '', full: 20, cond: { u: ['東大'], s: '物理', y0: 2020, y1: 2020, n: [1], kw: '' },
    ids: ['2020-1'], skip: [], rec: {}, redo: [], createdAt: 0, updatedAt: 0,
  };
  it('間の年度を「新しい問題」として出さない', () => {
    const merged = mergeCond(set.cond, { ...set.cond, y0: 2010, y1: 2010 });
    const skip = skipAfterAdd(set, items, merged, ['2010-1'], []);
    expect(skip).toEqual(['2015-1']);
    const after = { ...set, cond: merged, ids: ['2020-1', '2010-1'], skip };
    expect(newMatches(after, items)).toEqual([]);
    // あとから羅針盤に増えた問題は、今までどおり知らせる
    expect(newMatches(after, [...items, item(2012)]).map((x) => x.id)).toEqual(['2012-1']);
  });
  it('足す前から新しい問題として出ていたものは、外したものだけ入れないことにする', () => {
    const wide = { ...set, cond: { ...set.cond, y1: 2021 } };
    expect(newMatches(wide, items).map((x) => x.id)).toEqual(['2021-1']);
    expect(skipAfterAdd(wide, items, wide.cond, [], [])).toEqual([]);
    expect(skipAfterAdd(wide, items, wide.cond, [], ['2021-1'])).toEqual(['2021-1']);
  });
});

describe('過去問セット：解いた日（B4）', () => {
  it('朝4時までは前の日（今日やることと同じ）', () => {
    expect(today(Date.parse('2026-12-30T01:00:00+09:00'))).toBe('2026-12-29');
    expect(today(Date.parse('2026-12-30T04:00:00+09:00'))).toBe('2026-12-30');
  });
});

describe('入口の並び・目標：読んでいる間に変えた分を戻さない（C6）', () => {
  const ls = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v) });
  afterEach(() => {
    store.clear();
    ls.clear();
    gate = Promise.resolve();
  });
  it('並び', async () => {
    const { readLocalLayout, saveLayout, syncLayout, EMPTY_LAYOUT } = await import('../src/lib/homeLayout');
    store.set('users/u/home/layout', { order: ['old'], names: {}, hidden: [], at: 5 });
    let open = () => {};
    gate = new Promise((ok) => (open = ok));
    const p = syncLayout('u', EMPTY_LAYOUT);
    await saveLayout('u', { ...EMPTY_LAYOUT, order: ['new'] });
    open();
    expect(await p).toBeNull();
    expect(readLocalLayout('u').order).toEqual(['new']);
    // 変えていなければ、アカウントの新しいほうを出す
    ls.clear();
    store.set('users/u/home/layout', { order: ['old'], names: {}, hidden: [], at: 5 });
    expect((await syncLayout('u', EMPTY_LAYOUT))?.order).toEqual(['old']);
  });
  it('目標', async () => {
    const { readLocalGoals, saveGoals, syncGoals } = await import('../src/lib/homeGoals');
    store.set('users/u/home/goals', { goals: [{ id: 'a', name: '古い', date: '2027-01-16' }], at: 5 });
    let open = () => {};
    gate = new Promise((ok) => (open = ok));
    const p = syncGoals('u', { goals: [], at: 0 });
    await saveGoals('u', [{ id: 'b', name: '新しい', date: '2027-02-25' }]);
    open();
    expect(await p).toBeNull();
    expect(readLocalGoals('u').goals.map((g) => g.name)).toEqual(['新しい']);
  });
});

describe('そのほか', () => {
  it('待つ時間を過ぎたら失敗にする（B7・B8）', async () => {
    const { withTimeout } = await import('../src/lib/withTimeout');
    const { errText } = await import('../src/lib/errText');
    await expect(withTimeout(Promise.resolve(1), 50)).resolves.toBe(1);
    const e = await withTimeout(new Promise(() => {}), 10).catch((x: unknown) => x);
    expect(errText(e)).toContain('通信できませんでした');
  });
  it('学習状況の時刻は、端末の時間帯にかかわらず日本時間（C8）', async () => {
    const { whenLabel } = await import('../src/lib/activity');
    const t = Date.parse('2026-12-29T13:05:00+09:00');
    const tz = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      expect(new Date(t).getHours()).toBe(4);
      expect(whenLabel(t, t + 3600_000)).toBe('今日 13:05');
    } finally {
      process.env.TZ = tz;
    }
  });
  it('羅針盤の数式の道具は自分のサイトから読み、別の問題を開いたら「問題」から始める（C3・B11）', () => {
    const page = fs.readFileSync(new URL('../rashinban/index.html', import.meta.url), 'utf8');
    const src = /<script src="\.\.\/(assets\/mathjax-[^"]+)" async>/.exec(page)?.[1] ?? '';
    expect(fs.statSync(new URL('../public/' + src, import.meta.url)).size).toBeGreaterThan(2_000_000);
    expect(page).not.toMatch(/src="https?:/);
    expect(page).toContain("if (changed) detailTab = 'q'");
  });
});
