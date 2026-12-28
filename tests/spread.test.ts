import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 復習の日の分散（spreadRec。鉄壁で始め、2026-12-15 に和文英訳・英熟語にも）と、Fの確認期間（2/1〜2/20）。docs/WABUN.md
const src = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(src);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};
const SPREAD_CONST = pick(/const SPREAD_MIN_IV = [^\n]*\nconst spreadWin = [^\n]*\nconst spreadKind = [^\n]*\nconst spreadDecks = [^\n]*\nconst spreadIv = [^\n]*/);
const SPREAD = pick(/function spreadRec\(c, rec, now\)\{[\s\S]*?\n\}/);
const FIX_CONST = pick(/const FIX_WINDOWS = .*;/);
const FIX_DUE = pick(/function fixDue\(id, now\)\{[\s\S]*?\n\}/);
const FIX_REC = pick(/function fixRec\(c, prev, now\)\{[\s\S]*?\n\}/);

const DAY = 86400000;
const { startOfDay } = CC;   // 学習日の始まり（朝4時。2026-12-25 から。src/lib/cardCore.ts）
const NOW = new Date(2026, 11, 10, 20, 0).getTime();   // 2026-12-10 20:00
const TODAY = startOfDay(NOW);
const dayAt = (n: number) => startOfDay(TODAY + n * DAY + DAY / 2);

type Rec = { due: number; iv: number; [k: string]: unknown };
type Card = { id: string; _t?: boolean; _j?: boolean; ss?: string[]; cz?: boolean };
type Deck = { key?: string; kind: string; cards: Card[] };
function setup(loads: Record<number, number>, extra: Record<string, Rec> = {}, more: Deck[] = []) {
  // loads：今日から n 日後に期限が来る鉄壁カードの枚数。more：ほかの組（和文英訳・英熟語）のデッキ
  const cards: Card[] = [];
  const SRS: Record<string, Rec> = {};
  let i = 0;
  for (const [n, cnt] of Object.entries(loads)) {
    for (let j = 0; j < cnt; j++) { const id = 'tp-' + i++; cards.push({ id, _t: true }); SRS[id] = { due: dayAt(+n), iv: +n }; }
  }
  for (const [id, rec] of Object.entries(extra)) { cards.push({ id, _t: true }); SRS[id] = rec; }
  const env = {
    CC, DECKS: [{ kind: 'tango', cards }, { kind: 'wabun', cards: [{ id: 'w-1' }] } as Deck, ...more],
    SRS, sk: (c: { id: string }) => c.id, startOfDay, DAY, HIDDEN_DECKS: new Set(['kyodai', 'new2b']),
    solidIv: (c: { _t?: boolean; _j?: boolean }) => (c._t || c._j ? 7 : 21),
  };
  const fn = new Function(...Object.keys(env),
    SPREAD_CONST + '\n' + SPREAD + '\n' + FIX_CONST + '\n' + FIX_DUE + '\n' + FIX_REC + '\nreturn { spreadRec, fixDue, fixRec };');
  return Object.assign(fn(...Object.values(env)), { SRS }) as {
    spreadRec: (c: object, rec: Rec, now: number) => Rec;
    fixDue: (id: string, now: number) => number;
    fixRec: (c: object, prev: object | undefined, now: number) => Rec;
    SRS: Record<string, Rec>;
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

  it('7日後は3日前〜1日後の中で選ぶ（予定より前の空いた日へ）。定着済み（7日）だった記録は間隔7日のまま', () => {
    const { spreadRec } = setup({ 3: 0, 4: 5, 5: 20, 6: 20, 7: 30, 8: 25, 9: 0 });
    const r = spreadRec(T, { due: dayAt(7), iv: 7 }, NOW);
    expect(r.due).toBe(dayAt(4));
    expect(r.iv).toBe(7);   // 早めに置いても定着済みが学習中に戻らない（2026-12-15。前は4）
  });

  it('定着済みでない記録（6日）を早めに置いたときは、間隔を置いた日までの日数にそろえる', () => {
    const { spreadRec } = setup({ 3: 0, 4: 0, 5: 9, 6: 9, 7: 9 });
    const r = spreadRec(T, { due: dayAt(6), iv: 6 }, NOW);
    expect(r.due).toBe(dayAt(4));   // 6日後は2日前〜1日後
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

  it('和文英訳・英熟語も、それぞれの組の中で数えてならす（鉄壁やほかの組の枚数は数えない）', () => {
    // 鉄壁は 20日後だけ空いている。和文英訳は 21日後、英熟語は 18日後だけ空いている
    const wcards: Card[] = [], jcards: Card[] = [];
    const t = setup(flat(10, 25, 5, { 20: 0 }), {}, [{ key: 'w2', kind: 'wabun', cards: wcards }, { key: 'v', kind: 'juku', cards: jcards }]);
    const put = (cs: Card[], pre: string, loads: Record<number, number>, flag: Partial<Card>) => {
      let i = 0;
      for (const [n, cnt] of Object.entries(loads)) for (let j = 0; j < cnt; j++) {
        const id = pre + i++; cs.push({ id, ...flag }); t.SRS[id] = { due: dayAt(+n), iv: +n };
      }
    };
    put(wcards, 'w-', flat(10, 25, 3, { 21: 0 }), {});
    put(jcards, 'j-', flat(10, 25, 3, { 18: 0 }), { _j: true });
    const w = t.spreadRec({ id: 'w-x' }, { due: dayAt(20), iv: 20 }, NOW);
    expect(w.due).toBe(dayAt(21));
    expect(w.iv).toBe(21);
    const j = t.spreadRec({ id: 'j-x', _j: true }, { due: dayAt(20), iv: 20 }, NOW);
    expect(j.due).toBe(dayAt(18));
    expect(j.iv).toBe(18);
    const tp = t.spreadRec(T, { due: dayAt(20), iv: 20 }, NOW);
    expect(tp.due).toBe(dayAt(20));
  });

  it('和文英訳の定着の日数は21日。21日後の予定を早めに置いても間隔は21日のまま', () => {
    const wcards: Card[] = [];
    const t = setup({}, {}, [{ key: 'w2', kind: 'wabun', cards: wcards }]);
    for (let i = 0; i < 30; i++) { const id = 'w-' + i; wcards.push({ id }); t.SRS[id] = { due: dayAt(15 + (i % 10)), iv: 7 }; }
    for (let i = 0; i < 5; i++) t.SRS['w-' + (i * 10 + 3)] = { due: dayAt(40), iv: 7 };   // 18日後を空ける
    const r = t.spreadRec({ id: 'w-x' }, { due: dayAt(21), iv: 21 }, NOW);
    expect(r.due).toBeLessThan(dayAt(21));
    expect(r.iv).toBe(21);
  });

  it('隠しているデッキ（京大など）のカードは枚数に数えない', () => {
    const hcards: Card[] = [];
    const t = setup({}, {}, [{ key: 'kyodai', kind: 'wabun', cards: hcards }]);
    for (let i = 0; i < 10; i++) { const id = 'k-' + i; hcards.push({ id }); t.SRS[id] = { due: dayAt(19), iv: 9 }; }
    const r = t.spreadRec({ id: 'w-x' }, { due: dayAt(20), iv: 20 }, NOW);
    expect(r.due).toBe(dayAt(20));   // どの日も0枚なので予定日のまま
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
    const lo = new Date(2027, 1, 1, 4).getTime(), hi = new Date(2027, 1, 20, 4).getTime();   // 朝4時（学習日の始まり）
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
const HELPERS = pick(/const idHash = [^\n]*\nconst recId = [^\n]*\nconst moveRec = CC\.moveRec;[^\n]*/);
const APPLY = pick(/function applySpreadFix\(now\)\{[\s\S]*?\n\}/);
function setupFix(SRS: Record<string, Rec>, cards: { id: string; _t?: boolean; ss?: string[] }[]) {
  const env = {
    CC, DECKS: [{ kind: 'tango', cards }, { kind: 'wabun', cards: [{ id: 'w-1' }] }],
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
const md = (m: number, d: number) => new Date(m >= 12 ? 2026 : 2027, m - 1, d, 4).getTime();   // 復習日は朝4時（学習日の始まり）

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

// すでに決まっている復習を、広げた範囲で1回だけ置き直す（applyLevelFix。鉄壁は 12/13、和文英訳・英熟語は 12/15 から）
const LEVEL = pick(/const LEVEL_AT = [^\n]*\nconst LEVEL_ATS = [^\n]*\nconst levelKeys = [\s\S]*?\n\};\nconst levelGroup = [^\n]*\nfunction levelRec\([^\n]*\nfunction applyLevelFix\(now\)\{[\s\S]*?\n\}\nfunction levelPass\(now, kind\)\{[\s\S]*?\n\}/);
function setupLevel(SRS: Record<string, Rec>, cards: Card[], more: Deck[] = []) {
  const env = {
    CC, DECKS: [{ kind: 'tango', cards }, { kind: 'wabun', cards: [{ id: 'w-1' }] } as Deck, ...more],
    SRS, sk: (c: { id: string }) => c.id, startOfDay, DAY, HIDDEN_DECKS: new Set(['kyodai', 'new2b']), jukuKey: (id: string, dir: string) => id + dir,
    solidIv: (c: { _t?: boolean; _j?: boolean }) => (c._t || c._j ? 7 : 21),
    sensesOf: (c: { ss?: string[] }) => c.ss || [], senseKey: (c: { id: string }, i: number) => c.id + '~s' + i,
  };
  const fn = new Function(...Object.keys(env),
    SPREAD_CONST + '\n' + HELPERS + '\n' + LEVEL + '\nreturn { applyLevelFix, LEVEL_AT, LEVEL2_AT };');
  return fn(...Object.values(env)) as { applyLevelFix: (now: number) => boolean; LEVEL_AT: number; LEVEL2_AT: number };
}
const AT_1213 = new Date(2026, 11, 13, 21, 0).getTime();
const LAST = md(12, 12) + 10 * 3600 * 1000;

describe('applyLevelFix（すでに決まっている日を、広げた範囲で置き直す）', () => {
  it('山の日に集まった間隔7日の記録を、3日前〜1日後の空いた日に分け、lv を付けて間隔を足す（定着済みは7日を下回らない）。2回目は何もしない', () => {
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
      expect(r.iv).toBe(Math.max(7, 7 + Math.round((r.due - md(12, 19)) / DAY)));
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

describe('applyLevelFix（和文英訳・英熟語。2026-12-15）', () => {
  const AT_1215 = new Date(2026, 11, 15, 9, 0).getTime();

  it('英熟語は英→日・日→英の記録をそれぞれの中で数えてならす。LEVEL2_AT より前に解いた記録だけ動かす', () => {
    const SRS: Record<string, Rec> = {};
    const jcards: Card[] = [];
    for (let i = 0; i < 8; i++) {
      const id = 'j-' + i; jcards.push({ id, _j: true });
      SRS[id] = { due: md(12, 22), iv: 7, last: LAST };          // 英→日：12/22 に8枚
      SRS[id + '>je'] = { due: md(12, 26), iv: 7, last: LAST };  // 日→英：12/26 に8枚
    }
    jcards.push({ id: 'j-new', _j: true });
    const { applyLevelFix, LEVEL2_AT } = setupLevel(SRS, [], [{ key: 'v', kind: 'juku', cards: jcards }]);
    SRS['j-new'] = { due: md(12, 22), iv: 7, last: LEVEL2_AT + 1000 };   // ならし始めたあとに解いた分は動かさない
    expect(applyLevelFix(AT_1215)).toBe(true);
    const per = (suf: string) => {
      const m = new Map<number, number>();
      for (let i = 0; i < 8; i++) { const r = SRS['j-' + i + suf]; m.set(r.due, (m.get(r.due) || 0) + 1); }
      return m;
    };
    const ej = per(''), je = per('>je');
    expect(Math.max(...ej.values())).toBeLessThanOrEqual(2);   // 12/19〜12/23 の5日に分かれる
    expect(Math.max(...je.values())).toBeLessThanOrEqual(2);
    for (const d of ej.keys()) { expect(d).toBeGreaterThanOrEqual(md(12, 19)); expect(d).toBeLessThanOrEqual(md(12, 23)); }
    for (const d of je.keys()) { expect(d).toBeGreaterThanOrEqual(md(12, 23)); expect(d).toBeLessThanOrEqual(md(12, 27)); }
    expect(SRS['j-new'].due).toBe(md(12, 22));
    expect(applyLevelFix(AT_1215)).toBe(false);
  });

  it('和文英訳もならす。隠しているデッキ（京大など）の記録は動かさない', () => {
    const SRS: Record<string, Rec> = {};
    const wcards: Card[] = [], hcards: Card[] = [];
    for (let i = 0; i < 6; i++) { const id = 'w-' + i; wcards.push({ id }); SRS[id] = { due: md(12, 30), iv: 21, last: LAST }; }
    for (let i = 0; i < 6; i++) { const id = 'k-' + i; hcards.push({ id }); SRS[id] = { due: md(12, 30), iv: 21, last: LAST }; }
    const { applyLevelFix } = setupLevel(SRS, [], [{ key: 'w2', kind: 'wabun', cards: wcards }, { key: 'kyodai', kind: 'wabun', cards: hcards }]);
    expect(applyLevelFix(AT_1215)).toBe(true);
    expect(new Set(wcards.map(c => SRS[c.id].due)).size).toBe(6);   // 6枚が別々の日に
    for (const c of wcards) expect(SRS[c.id].iv).toBeGreaterThanOrEqual(21);   // 定着済み（21日）は21日を下回らない
    for (const c of hcards) expect(SRS[c.id].due).toBe(md(12, 30));
  });

  it('鉄壁は今までどおり 12/14 より前に解いた分だけ（12/14 に解いた分は解いたときにならしている）', () => {
    const SRS: Record<string, Rec> = {};
    const cards: Card[] = [];
    for (let i = 0; i < 6; i++) { const id = 'tp-' + i; cards.push({ id, _t: true }); SRS[id] = { due: md(12, 22), iv: 7, last: md(12, 14) + 3600000 }; }
    const { applyLevelFix } = setupLevel(SRS, cards);
    expect(applyLevelFix(AT_1215)).toBe(false);
    for (const c of cards) expect(SRS[c.id].due).toBe(md(12, 22));
  });
});
