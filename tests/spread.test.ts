import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 鉄壁の復習の日の分散（spreadRec）と、Fの確認期間（2/1〜2/20）。docs/WABUN.md
const src = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(src);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};
const SPREAD = pick(/function spreadRec\(c, rec, now\)\{[\s\S]*?\n\}/);
const FIX_CONST = pick(/const FIX_FROM_MD = .*;/);
const FIX_DUE = pick(/function fixDue\(id, now\)\{[\s\S]*?\n\}/);
const FIX_REC = pick(/function fixRec\(c, prev, now\)\{[\s\S]*?\n\}/);

const DAY = 86400000;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const NOW = new Date(2026, 11, 10, 20, 0).getTime();   // 2026-12-10 20:00
const TODAY = startOfDay(NOW);
const dayAt = (n: number) => startOfDay(TODAY + n * DAY + DAY / 2);

type Rec = { due: number; iv: number; [k: string]: unknown };
function setup(loads: Record<number, number>, extra: Record<string, Rec> = {}) {
  // loads：今日から n 日後に期限が来る鉄壁カードの枚数
  const cards: { id: string; _t?: boolean }[] = [];
  const SRS: Record<string, Rec> = {};
  let i = 0;
  for (const [n, cnt] of Object.entries(loads)) {
    for (let j = 0; j < cnt; j++) { const id = 'tp-' + i++; cards.push({ id, _t: true }); SRS[id] = { due: dayAt(+n), iv: +n }; }
  }
  for (const [id, rec] of Object.entries(extra)) { cards.push({ id, _t: true }); SRS[id] = rec; }
  const env = {
    DECKS: [{ kind: 'tango', cards }, { kind: 'wabun', cards: [{ id: 'w-1' }] }],
    SRS, sk: (c: { id: string }) => c.id, startOfDay, DAY, SPREAD_MIN_IV: 7,
    solidIv: (c: { _t?: boolean; _j?: boolean }) => (c._t || c._j ? 7 : 21),
  };
  const fn = new Function(...Object.keys(env),
    SPREAD + '\n' + FIX_CONST + '\n' + FIX_DUE + '\n' + FIX_REC + '\nreturn { spreadRec, fixDue, fixRec };');
  return fn(...Object.values(env)) as {
    spreadRec: (c: object, rec: Rec, now: number) => Rec;
    fixDue: (id: string, now: number) => number;
    fixRec: (c: object, prev: object | undefined, now: number) => Rec;
  };
}
const T = { id: 'tp-x', _t: true };

describe('spreadRec（鉄壁の復習の日を分散）', () => {
  it('20日後の予定は、前後2日のうち期限がいちばん少ない日に置き、間隔もその日までにそろえる', () => {
    const { spreadRec } = setup({ 18: 30, 19: 25, 20: 40, 21: 10, 22: 35 });
    const r = spreadRec(T, { due: dayAt(20), iv: 20, ef: 2.5 }, NOW);
    expect(r.due).toBe(dayAt(21));
    expect(r.iv).toBe(21);
    expect(r.ef).toBe(2.5);
  });

  it('同じ枚数なら予定日に近い日、さらに同じなら早い日', () => {
    const a = setup({ 18: 5, 19: 9, 20: 9, 21: 9, 22: 5 }).spreadRec(T, { due: dayAt(20), iv: 20 }, NOW);
    expect(a.due).toBe(dayAt(18));
    const b = setup({ 18: 9, 19: 9, 20: 9, 21: 9, 22: 9 }).spreadRec(T, { due: dayAt(20), iv: 20 }, NOW);
    expect(b.due).toBe(dayAt(20));
  });

  it('7日未満の間隔（翌日・3日後など）は動かさない', () => {
    const { spreadRec } = setup({ 2: 0, 3: 50, 4: 0 });
    const rec = { due: dayAt(3), iv: 3 };
    expect(spreadRec(T, rec, NOW)).toBe(rec);
  });

  it('7日後は前後1日の中で選ぶ', () => {
    const { spreadRec } = setup({ 5: 0, 6: 20, 7: 30, 8: 25, 9: 0 });
    expect(spreadRec(T, { due: dayAt(7), iv: 7 }, NOW).due).toBe(dayAt(6));
  });

  it('鉄壁以外（和文英訳・英熟語）は動かさない', () => {
    const { spreadRec } = setup({ 19: 0, 20: 50, 21: 0 });
    const rec = { due: dayAt(20), iv: 20 };
    expect(spreadRec({ id: 'w-1' }, rec, NOW)).toBe(rec);
    expect(spreadRec({ id: 'make_up', _j: true }, rec, NOW)).toBe(rec);
  });

  it('自分自身の今の期限は枚数に数えない', () => {
    // tp-x（今の期限は20日後）を数えると20日後が4枚になって19日後へ動くが、数えないので3枚どうしで予定日のまま
    const { spreadRec } = setup({ 18: 4, 19: 3, 20: 3, 21: 4, 22: 4 }, { 'tp-x': { due: dayAt(20), iv: 9 } });
    expect(spreadRec(T, { due: dayAt(20), iv: 20 }, NOW).due).toBe(dayAt(20));
  });
});

describe('Fの確認（fixRec・fixDue）', () => {
  it('忘れたことのない語は 2/1〜2/20 のどこかに確認が来る', () => {
    const { fixDue } = setup({});
    const lo = new Date(2027, 1, 1).getTime(), hi = new Date(2027, 1, 20).getTime();
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const d = fixDue('tp-' + String(i).padStart(4, '0'), NOW);
      expect(d).toBeGreaterThanOrEqual(lo);
      expect(d).toBeLessThanOrEqual(hi);
      seen.add(d);
    }
    expect(seen.size).toBe(20);
  });

  it('忘れたことのない語のFは分散で動かさない（確認期間の外に出さない）', () => {
    const { fixRec, fixDue } = setup({});
    const r = fixRec(T, { lapses: 0, reps: 2, ef: 2.5 }, NOW);
    expect(r.due).toBe(fixDue('tp-x', NOW));
    expect(r.fx).toBe(1);
  });

  it('忘れたことのある語のFは20日後を基準に、前後2日の空いている日に置く', () => {
    const { fixRec } = setup({ 18: 10, 19: 10, 20: 10, 21: 10, 22: 1 });
    const r = fixRec(T, { lapses: 1, reps: 1, ef: 2.1 }, NOW);
    expect(r.due).toBe(dayAt(22));
    expect(r.iv).toBe(22);
    expect(r.lapses).toBe(1);
    expect(r.fx).toBe(1);
  });
});

// すでに決まっている復習の日をならす（applySpreadFix。1回だけ）
const NEAR_CONST = pick(/const NEAR_SPREAD_UPTO = [^\n]*\n[^\n]*\n/);
const HELPERS = pick(/const idHash = [^\n]*\nconst recId = [^\n]*\nfunction moveRec\(st, due\)\{[^\n]*\}/);
const APPLY = pick(/function applySpreadFix\(now\)\{[\s\S]*?\n\}/);
function setupFix(SRS: Record<string, Rec>, cards: { id: string; _t?: boolean; ss?: string[] }[]) {
  const env = {
    DECKS: [{ kind: 'tango', cards }, { kind: 'wabun', cards: [{ id: 'w-1' }] }],
    SRS, sk: (c: { id: string }) => c.id, startOfDay, DAY, SPREAD_MIN_IV: 7,
    sensesOf: (c: { ss?: string[] }) => c.ss || [], senseKey: (c: { id: string }, i: number) => c.id + '~s' + i,
  };
  const fn = new Function(...Object.keys(env),
    FIX_CONST + '\n' + FIX_DUE + '\n' + NEAR_CONST + HELPERS + '\n' + APPLY + '\nreturn { applySpreadFix, fixDue, idHash };');
  return fn(...Object.values(env)) as {
    applySpreadFix: (now: number) => boolean; fixDue: (id: string, now: number) => number; idHash: (id: string) => number;
  };
}
const AT_1212 = new Date(2026, 11, 12, 11, 0).getTime();
const md = (m: number, d: number) => new Date(m >= 12 ? 2026 : 2027, m - 1, d).getTime();

describe('applySpreadFix（すでに決まっている日をならす）', () => {
  it('Fを押した×歴なしの記録は、2/11〜2/21 から今の確認期間（2/1〜2/20）の id で決まる日へ。×歴あり・F以外は動かさない', () => {
    const SRS: Record<string, Rec> = {
      'tp-1': { due: md(2, 15), iv: 60, fx: 1, lapses: 0 },
      'tp-2': { due: md(2, 15), iv: 60, fx: 1, lapses: 1 },
      'tp-3': { due: md(2, 15), iv: 60, lapses: 0 },
      'w-1~cz': { due: md(2, 21), iv: 70, fx: 1, lapses: 0 },
    };
    const { applySpreadFix, fixDue } = setupFix(SRS, []);
    expect(applySpreadFix(AT_1212)).toBe(true);
    const n1 = fixDue('tp-1', AT_1212);
    expect(SRS['tp-1'].due).toBe(n1);
    expect(n1).toBeGreaterThanOrEqual(md(2, 1));
    expect(n1).toBeLessThanOrEqual(md(2, 20));
    expect(SRS['tp-1'].iv).toBe(60 + Math.round((n1 - md(2, 15)) / DAY));
    expect(SRS['tp-2'].due).toBe(md(2, 15));
    expect(SRS['tp-3'].due).toBe(md(2, 15));
    expect(SRS['w-1~cz'].due).toBe(fixDue('w-1', AT_1212));
    expect(applySpreadFix(AT_1212)).toBe(false);   // 2回目は何もしない
  });

  it('12/14 までに来る鉄壁の間隔7日以上の確認は 12/16〜12/22 の id で決まる日へ。翌日・3日後、F、今日解いた分、12/15 以降の分は動かさない', () => {
    const SRS: Record<string, Rec> = {
      'tp-a': { due: md(12, 13), iv: 7, last: md(12, 6) },
      'tp-b': { due: md(12, 13), iv: 3, last: md(12, 10) },
      'tp-c': { due: md(12, 14), iv: 9, fx: 1, last: md(12, 5) },
      'tp-d': { due: md(12, 14), iv: 7, last: AT_1212 - 1000 },
      'tp-e': { due: md(12, 15), iv: 7, last: md(12, 8) },
    };
    const cards = ['tp-a', 'tp-b', 'tp-c', 'tp-d', 'tp-e'].map(id => ({ id, _t: true }));
    const { applySpreadFix, idHash } = setupFix(SRS, cards);
    expect(applySpreadFix(AT_1212)).toBe(true);
    const want = md(12, 16 + (idHash('tp-a') % 7));
    expect(SRS['tp-a'].due).toBe(want);
    expect(SRS['tp-a'].iv).toBe(7 + Math.round((want - md(12, 13)) / DAY));
    expect(SRS['tp-b'].due).toBe(md(12, 13));
    expect(SRS['tp-c'].due).toBe(md(12, 14));
    expect(SRS['tp-d'].due).toBe(md(12, 14));
    expect(SRS['tp-e'].due).toBe(md(12, 15));
    expect(applySpreadFix(AT_1212)).toBe(false);
  });

  it('意味が2つ以上のカードは、意味ごとの記録も同じ日に動かす', () => {
    const SRS: Record<string, Rec> = {
      'tp-m': { due: md(12, 13), iv: 7, last: md(12, 6) },
      'tp-m~s0': { due: md(12, 13), iv: 7 },
      'tp-m~s1': { due: md(12, 20), iv: 14 },
    };
    const { applySpreadFix } = setupFix(SRS, [{ id: 'tp-m', _t: true, ss: ['a', 'b'] }]);
    applySpreadFix(AT_1212);
    expect(SRS['tp-m~s0'].due).toBe(SRS['tp-m'].due);
    expect(SRS['tp-m~s1'].due).toBe(md(12, 20));
  });

  it('12/15 からは直近の分は動かさない', () => {
    const SRS: Record<string, Rec> = { 'tp-a': { due: md(12, 14), iv: 7, last: md(12, 7) } };
    const { applySpreadFix } = setupFix(SRS, [{ id: 'tp-a', _t: true }]);
    expect(applySpreadFix(new Date(2026, 11, 15, 8, 0).getTime())).toBe(false);
    expect(SRS['tp-a'].due).toBe(md(12, 14));
  });
});
