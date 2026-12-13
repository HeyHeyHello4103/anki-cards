import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 鉄壁の復習の日の分散（spreadRec）と、Fの確認期間（2/1〜2/20）。docs/WABUN.md
const src = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(src);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};
const SPREAD_CONST = pick(/const SPREAD_MIN_IV = [^\n]*\nconst spreadWin = [^\n]*/);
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
    SRS, sk: (c: { id: string }) => c.id, startOfDay, DAY,
    solidIv: (c: { _t?: boolean; _j?: boolean }) => (c._t || c._j ? 7 : 21),
  };
  const fn = new Function(...Object.keys(env),
    SPREAD_CONST + '\n' + SPREAD + '\n' + FIX_CONST + '\n' + FIX_DUE + '\n' + FIX_REC + '\nreturn { spreadRec, fixDue, fixRec };');
  return fn(...Object.values(env)) as {
    spreadRec: (c: object, rec: Rec, now: number) => Rec;
    fixDue: (id: string, now: number) => number;
    fixRec: (c: object, prev: object | undefined, now: number) => Rec;
  };
}
const T = { id: 'tp-x', _t: true };
// from〜to 日後をすべて n 枚にし、over で一部の日だけ変える
const flat = (from: number, to: number, n: number, over: Record<number, number> = {}) => {
  const o: Record<number, number> = {};
  for (let d = from; d <= to; d++) o[d] = d in over ? over[d] : n;
  return o;
};

describe('spreadRec（鉄壁の復習の日を分散）', () => {
  it('20日後の予定は、8日前〜3日後のうち期限がいちばん少ない日に置き、間隔もその日までにそろえる', () => {
    const { spreadRec } = setup(flat(10, 25, 30, { 19: 25, 20: 40, 21: 10, 22: 35 }));
    const r = spreadRec(T, { due: dayAt(20), iv: 20, ef: 2.5 }, NOW);
    expect(r.due).toBe(dayAt(21));
    expect(r.iv).toBe(21);
    expect(r.ef).toBe(2.5);
  });

  it('同じ枚数なら予定日に近い日、さらに同じなら早い日', () => {
    const a = setup(flat(10, 25, 9, { 17: 5, 23: 5 })).spreadRec(T, { due: dayAt(20), iv: 20 }, NOW);
    expect(a.due).toBe(dayAt(17));
    const b = setup(flat(10, 25, 9)).spreadRec(T, { due: dayAt(20), iv: 20 }, NOW);
    expect(b.due).toBe(dayAt(20));
  });

  it('4日未満の間隔（翌日・3日後）は動かさない', () => {
    const { spreadRec } = setup({ 2: 0, 3: 50, 4: 0 });
    const rec = { due: dayAt(3), iv: 3 };
    expect(spreadRec(T, rec, NOW)).toBe(rec);
  });

  it('7日後は3日前〜1日後の中で選ぶ（予定より前の空いた日へ）', () => {
    const { spreadRec } = setup({ 3: 0, 4: 5, 5: 20, 6: 20, 7: 30, 8: 25, 9: 0 });
    const r = spreadRec(T, { due: dayAt(7), iv: 7 }, NOW);
    expect(r.due).toBe(dayAt(4));
    expect(r.iv).toBe(4);
  });

  it('4日後は2日前〜1日後の中で選ぶ', () => {
    const { spreadRec } = setup({ 1: 0, 2: 3, 3: 9, 4: 9, 5: 9, 6: 0 });
    expect(spreadRec(T, { due: dayAt(4), iv: 4 }, NOW).due).toBe(dayAt(2));
  });

  it('いろいろな間隔・日の記録でも、1回の呼び出しで動き終わる（2回目は何もしない）。範囲の外には置かない', () => {
    const SRS: Record<string, Rec> = {};
    const cards: { id: string; _t: boolean }[] = [];
    let x = 12345;
    const rnd = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return x % n; };
    for (let i = 0; i < 400; i++) {
      const id = 'tp-r' + i, iv = 1 + rnd(40), d = 1 + rnd(30);
      cards.push({ id, _t: true });
      SRS[id] = { due: md(12, 13) + d * DAY, iv, last: LAST };
    }
    const before = JSON.parse(JSON.stringify(SRS));
    const { applyLevelFix } = setupLevel(SRS, cards);
    expect(applyLevelFix(AT_1213)).toBe(true);
    expect(applyLevelFix(AT_1213)).toBe(false);
    for (const c of cards) {
      const a = before[c.id], b = SRS[c.id], sh = Math.round((b.due - a.due) / DAY);
      if (a.iv < 4) { expect(sh).toBe(0); continue; }
      expect(sh).toBeGreaterThanOrEqual(-Math.max(1, Math.round(a.iv * 0.4)));
      expect(sh).toBeLessThanOrEqual(Math.max(1, Math.round(a.iv * 0.15)));
      expect(b.due).toBeGreaterThan(md(12, 13));
    }
  });

  it('今日や今日より前には置かない', () => {
    const { spreadRec } = setup({ 1: 9, 2: 9, 3: 9, 4: 9, 5: 9 });
    const r = spreadRec(T, { due: dayAt(2), iv: 10 }, NOW);   // 4日前〜2日後のうち、明日以降だけ
    expect(r.due).toBeGreaterThan(TODAY);
  });

  it('鉄壁以外（和文英訳・英熟語）は動かさない', () => {
    const { spreadRec } = setup({ 19: 0, 20: 50, 21: 0 });
    const rec = { due: dayAt(20), iv: 20 };
    expect(spreadRec({ id: 'w-1' }, rec, NOW)).toBe(rec);
    expect(spreadRec({ id: 'make_up', _j: true }, rec, NOW)).toBe(rec);
  });

  it('自分自身の今の期限は枚数に数えない', () => {
    // tp-x（今の期限は20日後）を数えると20日後が4枚になって19日後へ動くが、数えないので3枚どうしで予定日のまま
    const { spreadRec } = setup(flat(10, 25, 4, { 19: 3, 20: 3 }), { 'tp-x': { due: dayAt(20), iv: 9 } });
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

  it('忘れたことのある語のFは20日後を基準に、8日前〜3日後の空いている日に置く', () => {
    const { fixRec } = setup(flat(10, 25, 10, { 22: 1 }));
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

// すでに決まっている鉄壁の復習を、広げた範囲で1回だけ置き直す（applyLevelFix）
const LEVEL = pick(/const LEVEL_AT = [^\n]*\nfunction applyLevelFix\(now\)\{[\s\S]*?\n\}\nfunction levelPass\(now\)\{[\s\S]*?\n\}/);
function setupLevel(SRS: Record<string, Rec>, cards: { id: string; _t?: boolean; ss?: string[] }[]) {
  const env = {
    DECKS: [{ kind: 'tango', cards }, { kind: 'wabun', cards: [{ id: 'w-1' }] }],
    SRS, sk: (c: { id: string }) => c.id, startOfDay, DAY,
    sensesOf: (c: { ss?: string[] }) => c.ss || [], senseKey: (c: { id: string }, i: number) => c.id + '~s' + i,
  };
  const fn = new Function(...Object.keys(env),
    SPREAD_CONST + '\n' + HELPERS + '\n' + LEVEL + '\nreturn { applyLevelFix, LEVEL_AT };');
  return fn(...Object.values(env)) as { applyLevelFix: (now: number) => boolean; LEVEL_AT: number };
}
const AT_1213 = new Date(2026, 11, 13, 21, 0).getTime();
const LAST = md(12, 12) + 10 * 3600 * 1000;

describe('applyLevelFix（すでに決まっている日を、広げた範囲で置き直す）', () => {
  it('山の日に集まった間隔7日の記録を、3日前〜1日後の空いた日に分け、lv を付けて間隔を足す。2回目は何もしない', () => {
    const SRS: Record<string, Rec> = {};
    const cards: { id: string; _t: boolean }[] = [];
    for (let i = 0; i < 10; i++) { const id = 'tp-' + i; cards.push({ id, _t: true }); SRS[id] = { due: md(12, 19), iv: 7, last: LAST }; }
    const { applyLevelFix } = setupLevel(SRS, cards);
    expect(applyLevelFix(AT_1213)).toBe(true);
    const per = new Map<number, number>();
    for (const c of cards) {
      const r = SRS[c.id];
      expect(r.due).toBeGreaterThanOrEqual(md(12, 16));
      expect(r.due).toBeLessThanOrEqual(md(12, 20));
      expect(r.iv).toBe(7 + Math.round((r.due - md(12, 19)) / DAY));
      if (r.due !== md(12, 19)) expect(r.lv).toBe(1);
      per.set(r.due, (per.get(r.due) || 0) + 1);
    }
    expect(Math.max(...per.values())).toBe(2);   // 10枚が 12/16〜12/20 の5日に2枚ずつ
    expect(applyLevelFix(AT_1213)).toBe(false);
  });

  it('F・4日未満・今日までに来る分・置き直し済み（lv）・12/14 以降に解いた分は動かさない', () => {
    const SRS: Record<string, Rec> = {
      'tp-f': { due: md(12, 19), iv: 9, fx: 1, last: LAST },
      'tp-s': { due: md(12, 16), iv: 3, last: LAST },
      'tp-t': { due: md(12, 13), iv: 7, last: md(12, 6) },
      'tp-l': { due: md(12, 19), iv: 7, lv: 1, last: LAST },
      'tp-n': { due: md(12, 21), iv: 7, last: new Date(2026, 11, 14, 9, 0).getTime() },
    };
    const extra: Record<string, Rec> = {};
    for (let i = 0; i < 6; i++) extra['tp-z' + i] = { due: md(12, 19), iv: 2, last: LAST };   // 12/19 を混ませる（自分は動かない）
    for (let i = 0; i < 6; i++) extra['tp-y' + i] = { due: md(12, 21), iv: 2, last: LAST };
    Object.assign(SRS, extra);
    const before = JSON.stringify(SRS);
    const cards = Object.keys(SRS).map(id => ({ id, _t: true }));
    const { applyLevelFix } = setupLevel(SRS, cards);
    expect(applyLevelFix(new Date(2026, 11, 14, 21, 0).getTime())).toBe(false);
    expect(JSON.stringify(SRS)).toBe(before);
  });

  it('いろいろな間隔・日の記録でも、1回の呼び出しで動き終わる（2回目は何もしない）。範囲の外には置かない', () => {
    const SRS: Record<string, Rec> = {};
    const cards: { id: string; _t: boolean }[] = [];
    let x = 12345;
    const rnd = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return x % n; };
    for (let i = 0; i < 400; i++) {
      const id = 'tp-r' + i, iv = 1 + rnd(40), d = 1 + rnd(30);
      cards.push({ id, _t: true });
      SRS[id] = { due: md(12, 13) + d * DAY, iv, last: LAST };
    }
    const before = JSON.parse(JSON.stringify(SRS));
    const { applyLevelFix } = setupLevel(SRS, cards);
    expect(applyLevelFix(AT_1213)).toBe(true);
    expect(applyLevelFix(AT_1213)).toBe(false);
    for (const c of cards) {
      const a = before[c.id], b = SRS[c.id], sh = Math.round((b.due - a.due) / DAY);
      if (a.iv < 4) { expect(sh).toBe(0); continue; }
      expect(sh).toBeGreaterThanOrEqual(-Math.max(1, Math.round(a.iv * 0.4)));
      expect(sh).toBeLessThanOrEqual(Math.max(1, Math.round(a.iv * 0.15)));
      expect(b.due).toBeGreaterThan(md(12, 13));
    }
  });

  it('今日や今日より前には置かない', () => {
    const SRS: Record<string, Rec> = {};
    const cards: { id: string; _t: boolean }[] = [];
    for (let i = 0; i < 5; i++) { const id = 'tp-' + i; cards.push({ id, _t: true }); SRS[id] = { due: md(12, 14), iv: 10, last: LAST }; }
    const { applyLevelFix } = setupLevel(SRS, cards);
    applyLevelFix(AT_1213);
    for (const c of cards) expect(SRS[c.id].due).toBeGreaterThanOrEqual(md(12, 14));
  });

  it('意味が2つ以上のカードは、カードと同じ日に来る意味の記録だけ同じ日に動かす', () => {
    const SRS: Record<string, Rec> = {
      'tp-m': { due: md(12, 19), iv: 7, last: LAST },
      'tp-m~s0': { due: md(12, 19), iv: 7 },
      'tp-m~s1': { due: md(12, 25), iv: 14 },
    };
    const cards = [{ id: 'tp-m', _t: true, ss: ['a', 'b'] }];
    for (let i = 0; i < 5; i++) { const id = 'tp-c' + i; cards.push({ id, _t: true, ss: [] }); SRS[id] = { due: md(12, 19), iv: 2, last: LAST }; }
    const { applyLevelFix } = setupLevel(SRS, cards);
    expect(applyLevelFix(AT_1213)).toBe(true);
    expect(SRS['tp-m'].due).not.toBe(md(12, 19));
    expect(SRS['tp-m~s0'].due).toBe(SRS['tp-m'].due);
    expect(SRS['tp-m~s0'].lv).toBe(1);
    expect(SRS['tp-m~s1'].due).toBe(md(12, 25));
  });
});
