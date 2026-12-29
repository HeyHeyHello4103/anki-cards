import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 復習の日の分散（日ならし）を、古文・漢文と地理のカードにも（本人の希望・2026-12-15「暗記カード全てならす機能つけれん？」）。
// 英単語（鉄壁）の spreadRec・applyLevelFix と同じ仕組み（tests/spread.test.ts）。docs/KOBUN330.md・docs/CHIRI.md
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const pickFrom = (src: string) => (re: RegExp) => {
  const m = re.exec(src);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};

const DAY = 86400000;
const { startOfDay } = CC;   // 学習日の始まり（朝4時。2026-12-25 から。src/lib/cardCore.ts）
const NOW = new Date(2026, 11, 15, 20, 0).getTime();   // 2026-12-15 20:00
const TODAY = startOfDay(NOW);
const dayAt = (n: number) => startOfDay(TODAY + n * DAY + DAY / 2);
const md = (m: number, d: number) => new Date(m >= 12 ? 2026 : 2027, m - 1, d, 4).getTime();   // 復習日は朝4時（学習日の始まり）
const LAST = md(12, 13) + 10 * 3600 * 1000;   // ならし始める前に解いた記録

type Rec = { due: number; iv: number; [k: string]: unknown };
type Card = { id: string; _t?: boolean; _kb?: boolean; ss?: string[] };
type Deck = { key: string; kind?: string; parent?: string; cards: Card[] };
type Fns = {
  spreadRec: (c: Card, rec: Rec, now: number) => Rec;
  applyLevelFix: (now: number) => boolean;
  LEVEL_AT: number;
};
// 今日から n 日後に期限が来るカードを、loads の枚数だけ作る
function fill(deck: Deck, SRS: Record<string, Rec>, pre: string, loads: Record<number, number>, flag: Partial<Card> = {}) {
  let i = 0;
  for (const [n, cnt] of Object.entries(loads)) for (let j = 0; j < cnt; j++) {
    const id = pre + i++; deck.cards.push({ id, ...flag }); SRS[id] = { due: dayAt(+n), iv: +n, last: LAST };
  }
}
const flat = (from: number, to: number, n: number, over: Record<number, number> = {}) => {
  const o: Record<number, number> = {};
  for (let d = from; d <= to; d++) o[d] = d in over ? over[d] : n;
  return o;
};

/* ===== 古文・漢文（kobun330/）===== */
const K = pickFrom(read('kobun330/index.html'));
const K_CODE = [
  K(/const SPREAD_MIN_IV = [^\n]*\nconst spreadWin = [^\n]*\nconst spreadKind = [^\n]*\nconst spreadDecks = [^\n]*\nconst spreadIv = [^\n]*/),
  K(/function spreadRec\(c, rec, now\)\{[\s\S]*?\n\}/),
  K(/const LEVEL_AT = [^\n]*\nconst idHash = [^\n]*\nconst moveRec = [^\n]*\nfunction levelRec\([^\n]*\nfunction applyLevelFix\(now\)\{[\s\S]*?\n\}\nfunction levelPass\(now, kind\)\{[\s\S]*?\n\}/),
].join('\n');
function kobun(DECKS: Deck[], SRS: Record<string, Rec>): Fns {
  const env = {
    CC, DECKS, SRS, startOfDay, DAY, HIDDEN_DECKS: new Set(['kyodai', 'new2b']),
    sk: (c: Card) => c.id, solidIv: () => 7,
    sensesOf: (c: Card) => (c.ss && c.ss.length > 1 ? c.ss : []), senseKey: (c: Card, i: number) => c.id + '~s' + i,
  };
  return new Function(...Object.keys(env), K_CODE + '\nreturn { spreadRec, applyLevelFix, LEVEL_AT };')(...Object.values(env)) as Fns;
}
const kDecks = () => [
  { key: 'k330', kind: 'tango', cards: [] as Card[] },
  { key: 'k330ex', kind: 'tango', parent: 'k330', cards: [] as Card[] },
  { key: 'kb', kind: 'kanbun', cards: [] as Card[] },
  { key: 'kbex', kind: 'kanbun', parent: 'kb', cards: [] as Card[] },
];

describe('古文・漢文：spreadRec（解いたときに空いた日へ）', () => {
  it('古文と漢文は別々に数える。古文は単語と例文を合わせて数える', () => {
    const D = kDecks(), SRS: Record<string, Rec> = {};
    fill(D[0], SRS, 'k330-', flat(10, 25, 3, { 21: 0 }), { _t: true });
    fill(D[1], SRS, 'k330-e', flat(10, 25, 2, { 21: 0, 19: 0 }), { _t: true });   // 例文は 19日後も空いているが、単語と合わせると 21日後がいちばん少ない
    fill(D[2], SRS, 'kb-', flat(10, 25, 4, { 18: 0 }), { _t: true, _kb: true });
    fill(D[3], SRS, 'kb-e', flat(10, 25, 4, { 18: 0 }), { _t: true, _kb: true });
    const f = kobun(D, SRS);
    const k = f.spreadRec({ id: 'k330-x', _t: true }, { due: dayAt(20), iv: 20 }, NOW);
    expect(k.due).toBe(dayAt(21));
    expect(k.iv).toBe(21);
    const b = f.spreadRec({ id: 'kb-x', _t: true, _kb: true }, { due: dayAt(20), iv: 20 }, NOW);
    expect(b.due).toBe(dayAt(18));
    expect(b.iv).toBe(18);
  });

  it('初見○の7日後を早めに置いても、間隔は7日のまま（定着済みのまま）', () => {
    const D = kDecks(), SRS: Record<string, Rec> = {};
    fill(D[0], SRS, 'k330-', { 4: 0, 5: 9, 6: 9, 7: 9, 8: 9 }, { _t: true });
    const r = kobun(D, SRS).spreadRec({ id: 'k330-x', _t: true }, { due: dayAt(7), iv: 7, reps: 2 }, NOW);
    expect(r.due).toBe(dayAt(4));
    expect(r.iv).toBe(7);
    expect(r.reps).toBe(2);
  });

  it('翌日・3日後（4日未満）と、10分後（できなかった）は動かさない', () => {
    const D = kDecks(), SRS: Record<string, Rec> = {};
    fill(D[0], SRS, 'k330-', { 1: 0, 2: 50, 3: 50, 4: 0 }, { _t: true });
    const f = kobun(D, SRS);
    const a = { due: dayAt(3), iv: 3 }, b = { due: NOW + 600000, iv: 0 };
    expect(f.spreadRec({ id: 'k330-x', _t: true }, a, NOW)).toBe(a);
    expect(f.spreadRec({ id: 'k330-x', _t: true }, b, NOW)).toBe(b);
  });
});

describe('古文・漢文：applyLevelFix（今の予定を1回ならす）', () => {
  const AT = new Date(2026, 11, 15, 9, 0).getTime();

  it('山の日に集まった記録を空いた日に分け、lv を付ける。2回目は何もしない。範囲の外・今日より前には置かない', () => {
    const D = kDecks(), SRS: Record<string, Rec> = {};
    for (let i = 0; i < 12; i++) { const id = 'k330-' + i; D[0].cards.push({ id, _t: true }); SRS[id] = { due: md(12, 22), iv: 7, last: LAST }; }
    for (let i = 0; i < 10; i++) { const id = 'kb-' + i; D[2].cards.push({ id, _t: true, _kb: true }); SRS[id] = { due: md(12, 22), iv: 10, last: LAST }; }
    const f = kobun(D, SRS);
    expect(f.applyLevelFix(AT)).toBe(true);
    const per = (cs: Card[]) => { const m = new Map<number, number>(); cs.forEach(c => m.set(SRS[c.id].due, (m.get(SRS[c.id].due) || 0) + 1)); return m; };
    const k = per(D[0].cards), b = per(D[2].cards);
    expect(Math.max(...k.values())).toBeLessThanOrEqual(3);   // 12枚が 12/19〜12/23 の5日に
    expect(Math.max(...b.values())).toBeLessThanOrEqual(2);   // 10枚が 12/18〜12/24 の7日に（4日前〜2日後）
    for (const d of k.keys()) { expect(d).toBeGreaterThanOrEqual(md(12, 19)); expect(d).toBeLessThanOrEqual(md(12, 23)); }
    for (const d of b.keys()) { expect(d).toBeGreaterThanOrEqual(md(12, 18)); expect(d).toBeLessThanOrEqual(md(12, 24)); }
    for (const c of D[0].cards) {
      const r = SRS[c.id];
      expect(r.iv).toBe(Math.max(7, 7 + Math.round((r.due - md(12, 22)) / DAY)));
      if (r.due !== md(12, 22)) expect(r.lv).toBe(1);
    }
    expect(f.applyLevelFix(AT)).toBe(false);
  });

  it('F・4日未満・今日までの分・ならし始めたあとに解いた分は動かさない', () => {
    const D = kDecks(), SRS: Record<string, Rec> = {};
    const f = kobun(D, SRS);
    const recs: Record<string, Rec> = {
      'k330-f': { due: md(12, 22), iv: 9, fx: 1, last: LAST },
      'k330-s': { due: md(12, 22), iv: 3, last: LAST },
      'k330-t': { due: md(12, 15), iv: 7, last: md(12, 8) },
      'k330-n': { due: md(12, 22), iv: 7, last: f.LEVEL_AT + 1000 },
    };
    for (let i = 0; i < 6; i++) recs['k330-z' + i] = { due: md(12, 22), iv: 2, last: LAST };   // 12/22 を混ませる（自分は動かない）
    for (const [id, r] of Object.entries(recs)) { D[0].cards.push({ id, _t: true }); SRS[id] = r; }
    const before = JSON.stringify(SRS);
    expect(f.applyLevelFix(AT)).toBe(false);
    expect(JSON.stringify(SRS)).toBe(before);
  });

  it('答えが2つ以上のカードは、カードと同じ日に来る答えの記録も同じ日に動かす', () => {
    const D = kDecks(), SRS: Record<string, Rec> = {
      'kb-001': { due: md(12, 22), iv: 7, last: LAST },
      'kb-001~s0': { due: md(12, 22), iv: 7 },
      'kb-001~s1': { due: md(12, 28), iv: 14 },
    };
    D[2].cards.push({ id: 'kb-001', _t: true, _kb: true, ss: ['読み', '意味'] });
    for (let i = 0; i < 5; i++) { const id = 'kb-c' + i; D[2].cards.push({ id, _t: true, _kb: true }); SRS[id] = { due: md(12, 22), iv: 2, last: LAST }; }
    expect(kobun(D, SRS).applyLevelFix(AT)).toBe(true);
    expect(SRS['kb-001'].due).not.toBe(md(12, 22));
    expect(SRS['kb-001~s0'].due).toBe(SRS['kb-001'].due);
    expect(SRS['kb-001~s0'].lv).toBe(1);
    expect(SRS['kb-001~s1'].due).toBe(md(12, 28));
  });
});

/* ===== 地理（chiri/）===== */
const C = pickFrom(read('chiri/index.html'));
const C_CODE = [
  C(/const SPREAD_MIN_IV = [^\n]*\nconst spreadWin = [^\n]*\nconst spreadIv = [^\n]*/),
  C(/function spreadRec\(c, rec, now\)\{[\s\S]*?\n\}/),
  C(/const LEVEL_AT = [^\n]*\nconst idHash = [^\n]*\nconst moveRec = [^\n]*\nfunction levelRec\([^\n]*\nfunction applyLevelFix\(now\)\{[\s\S]*?\n\}\nfunction levelPass\(now\)\{[\s\S]*?\n\}/),
].join('\n');
function chiri(DECKS: Deck[], SRS: Record<string, Rec>): Fns {
  const env = { CC, DECKS, SRS, startOfDay, DAY, SOLID_IV: 7, sk: (c: Card) => c.id, senseKey: (c: Card, i: number) => c.id + '~s' + i };
  return new Function(...Object.keys(env), C_CODE + '\nreturn { spreadRec, applyLevelFix, LEVEL_AT };')(...Object.values(env)) as Fns;
}
const cDecks = () => [
  { key: 'print', cards: [] as Card[] },
  { key: 'map', parent: 'print', cards: [] as Card[] },
  { key: 'koku', cards: [] as Card[] },
];

describe('地理：spreadRec と applyLevelFix', () => {
  it('地理のデッキ全部（地図から答える・国の特徴なども）を合わせて数える', () => {
    const D = cDecks(), SRS: Record<string, Rec> = {};
    fill(D[0], SRS, 'p-', flat(10, 25, 2, { 17: 0, 22: 0 }));
    fill(D[1], SRS, 'm-', flat(10, 25, 1, { 17: 0, 22: 0 }));
    fill(D[2], SRS, 'c-', flat(10, 25, 1, { 22: 0 }));   // 国の特徴は 17日後に1枚 → 合わせると 22日後がいちばん少ない
    const r = chiri(D, SRS).spreadRec({ id: 'p-x' }, { due: dayAt(20), iv: 20 }, NOW);
    expect(r.due).toBe(dayAt(22));
    expect(r.iv).toBe(22);
  });

  it('初見○の7日後を早めに置いても、間隔は7日のまま', () => {
    const D = cDecks(), SRS: Record<string, Rec> = {};
    fill(D[0], SRS, 'p-', { 5: 0, 6: 9, 7: 9, 8: 9 });
    const r = chiri(D, SRS).spreadRec({ id: 'p-x' }, { due: dayAt(7), iv: 7 }, NOW);
    expect(r.due).toBe(dayAt(5));   // 4日後・5日後とも0枚なので、予定日に近い5日後
    expect(r.iv).toBe(7);
  });

  it('今の予定をならす。答えが2つ以上のカードは同じ日に来る答えの記録も動かす。2回目は何もしない', () => {
    const D = cDecks(), SRS: Record<string, Rec> = {};
    for (let i = 0; i < 10; i++) { const id = 'p-' + i; D[0].cards.push({ id }); SRS[id] = { due: md(12, 24), iv: 9, last: LAST }; }
    D[0].cards.push({ id: 'p-m', ss: ['a', 'b'] });
    SRS['p-m'] = { due: md(12, 24), iv: 9, last: LAST };
    SRS['p-m~s0'] = { due: md(12, 24), iv: 9 };
    SRS['p-m~s1'] = { due: md(12, 24), iv: 9 };
    const f = chiri(D, SRS), AT = new Date(2026, 11, 15, 9, 0).getTime();
    expect(f.applyLevelFix(AT)).toBe(true);
    const m = new Map<number, number>();
    D[0].cards.forEach(c => m.set(SRS[c.id].due, (m.get(SRS[c.id].due) || 0) + 1));
    expect(Math.max(...m.values())).toBeLessThanOrEqual(2);   // 11枚が 12/20〜12/25 の6日に
    expect(SRS['p-m~s0'].due).toBe(SRS['p-m'].due);
    expect(SRS['p-m~s1'].due).toBe(SRS['p-m'].due);
    expect(f.applyLevelFix(AT)).toBe(false);
  });
});

/* ===== どのページでも、解いたとき・F・記録を読み込んだときにならす ===== */
describe('つなぎ方', () => {
  it.each(['wabun/index.html', 'kobun330/index.html', 'chiri/index.html', 'ichimon/index.html'])('%s：評価・F（忘れたことのあるカード）・記録の取り込みでならす', (p) => {
    const s = read(p);
    expect(s).toMatch(/const gradeRec = \(c, prev, g, now\) => spreadRec\(c, /);
    expect(s).toContain('return far ? spreadRec(c, rec, now) : rec;');
    expect(s).toMatch(/\nfunction fixRecs\(\)\{ \[[^\n]*, applyLevelFix\]\.forEach\(f => f\(\)\); \}/);   // ならすのは、ほかの引き継ぎのあと
    expect(s).not.toMatch(/gradeRec\((?!c, )[^)]*\)/);   // gradeRec は必ずカードを渡す
  });

  it('古文・漢文と地理は、カードを読み込んだときにも今の予定をならす', () => {
    expect(read('kobun330/index.html')).toContain('if (applyLevelFix()) saveAll();');
    expect(read('chiri/index.html')).toContain('if (applyLevelFix()) saveAll();');
    expect(read('ichimon/index.html')).toContain('if (applyLevelFix()) saveAll();');
  });
});

describe('古文の付録', () => {
  it('付録のカード（_t の印がなくても）は古文の組で数えてならす', () => {
    const D = [...kDecks(), { key: 'k330fu', kind: 'tango', parent: 'k330', cards: [] as Card[] }], SRS: Record<string, Rec> = {};
    fill(D[0], SRS, 'k330-', flat(10, 25, 3, { 22: 0 }), { _t: true });
    const r = kobun(D, SRS).spreadRec({ id: 'k330-fu-x' }, { due: dayAt(20), iv: 20 }, NOW);
    expect(r.due).toBe(dayAt(22));
  });
});
