import { describe, expect, it } from 'vitest';
import type { Attempt, Item, KSet } from '../src/kakoset/logic';
import {
  cardRows,
  kyotsuLine,
  mergeRows,
  deckLabel,
  shownName,
  kakoCandidates,
  kakoId,
  kakoProgress,
  machigaiRow,
  matchKako,
  newOfferCode,
  offerLeft,
  offerSig,
  readDay,
  readOffer,
  readReport,
  setBase,
  type KakoEntry,
} from '../src/today/logic';

const mk = (id: string, u: string, y: number, n: number): Item => ({ id, u, s: '物理', y, n, lab: `第${n}問`, t: '', an: false, sol: false, b: null });
const items = [mk('a1', '東大', 2014, 1), mk('a2', '東大', 2014, 2), mk('b1', '東大', 2015, 1), mk('b2', '東大', 2015, 2), mk('c1', '東大', 2016, 1), mk('c2', '東大', 2016, 2)];
const byId = new Map(items.map((it) => [it.id, it]));
const at = (d: string): Attempt => ({ p: 20, d, t: null, m: '' });
const set = (rec: Record<string, Attempt[]>, name = '東大 物理 2014–2016'): KSet => ({
  id: 's1',
  name,
  full: 20,
  cond: { u: ['東大'], s: '物理', y0: 2014, y1: 2016, n: [], kw: '' },
  ids: items.map((it) => it.id),
  skip: [],
  rec,
  redo: [],
  createdAt: 0,
  updatedAt: 0,
});

describe('readDay', () => {
  it('形の違う項目と重複を捨てる', () => {
    const d = readDay({
      items: [
        { id: 'x', k: 'free', t: '  予習  ', done: true },
        { id: 'x', k: 'free', t: '二重', done: false },
        { id: 'y', k: 'free', t: '   ' },
        { id: 'z', k: 'kako', set: 's1', u: '東大', y: 2015, label: '東大 物理 2015' },
        { id: 'w', k: 'other' },
        'bad',
      ],
      hide: ['wabun:a', 'wabun:a', 3],
      at: 5,
    });
    expect(d.items).toEqual([
      { id: 'x', k: 'free', t: '予習', done: true },
      { id: 'z', k: 'kako', set: 's1', u: '東大', y: 2015, label: '東大 物理 2015' },
    ]);
    expect(d.hide).toEqual(['wabun:a']);
    expect(d.off).toEqual({ sig: '', took: [], no: [], skip: false, fix: false });
    expect(d.meta).toEqual({});
    expect(d.snap).toEqual([]);
    expect(d.at).toBe(5);
  });
  it('中身がなければ空', () => {
    expect(readDay(undefined).items).toEqual([]);
  });
});

describe('readReport', () => {
  it('デッキの残りを読み、名前がなければキーを使う', () => {
    expect(readReport({ day: '2026-12-11', at: 9, decks: { a: { left: 3.4, last: 1 }, b: 'x' } })).toEqual({
      day: '2026-12-11',
      at: 9,
      decks: { a: { n: 'a', left: 3, last: 1 } },
    });
    expect(readReport({ decks: {} })).toBeNull();
  });
});

describe('setBase', () => {
  it('後ろの年度の範囲を落とす', () => {
    expect(setBase('東大 物理 2001–2026')).toBe('東大 物理');
    expect(setBase('東大 化学 2015')).toBe('東大 化学');
    expect(setBase('2020')).toBe('2020');
  });
});

describe('kakoProgress', () => {
  it('今日以降の日付の記録がある大問を数える', () => {
    const e: KakoEntry = { id: kakoId('s1', '東大', 2015), k: 'kako', set: 's1', u: '東大', y: 2015, label: '' };
    const s = set({ b1: [at('2026-12-11')], b2: [at('2026-12-10')] });
    expect(kakoProgress(s, byId, e, '2026-12-11')).toEqual({ done: 1, total: 2 });
  });
});

describe('kakoCandidates', () => {
  it('解いた年度の次を出す', () => {
    const s = set({ a1: [at('2026-12-01')], a2: [at('2026-12-01')] });
    expect(kakoCandidates([s], byId, [])).toEqual([{ set: 's1', u: '東大', y: 2015, label: '東大 物理 2015' }]);
  });
  it('解いた年度がなく途中の年度があれば、それを出す', () => {
    const s = set({ b1: [at('2026-12-01')] });
    expect(kakoCandidates([s], byId, []).map((c) => c.y)).toEqual([2015]);
  });
  it('1題だけ試した新しい年度には引っぱられない', () => {
    const s = set({ a1: [at('2026-12-01')], a2: [at('2026-12-02')], c2: [at('2026-12-05')] });
    expect(kakoCandidates([s], byId, []).map((c) => c.y)).toEqual([2015]);
  });
  it('最新の年度まで解いていたら、その前のいちばん近い年度に戻る', () => {
    const s = set({ c1: [at('2026-12-01')], c2: [at('2026-12-01')] });
    expect(kakoCandidates([s], byId, []).map((c) => c.y)).toEqual([2015]);
  });
  it('新しい年度から順に戻っている人には、その前の年度を出す', () => {
    const s = set({ c1: [at('2026-12-01')], c2: [at('2026-12-01')], b1: [at('2026-12-03')], b2: [at('2026-12-03')] });
    expect(kakoCandidates([s], byId, []).map((c) => c.y)).toEqual([2014]);
  });
  it('年度をとびとびに解いていても、いちばん新しい解いた年度の次を出す', () => {
    const s = set({ b1: [at('2026-12-01')], b2: [at('2026-12-01')], a1: [at('2026-12-05')], a2: [at('2026-12-05')] });
    expect(kakoCandidates([s], byId, []).map((c) => c.y)).toEqual([2016]);
  });
  it('記録がなければいちばん古い年度', () => {
    expect(kakoCandidates([set({})], byId, []).map((c) => c.y)).toEqual([2014]);
  });
  it('すでにリストにある年度は出さない', () => {
    const s = set({});
    const have: KakoEntry = { id: kakoId('s1', '東大', 2014), k: 'kako', set: 's1', u: '東大', y: 2014, label: '' };
    expect(kakoCandidates([s], byId, [have])).toEqual([]);
  });
});

describe('cardRows', () => {
  const DAY = 86400000;
  const now = 100 * DAY;
  const dayStart = now - 2 * 3600000;
  const report = (at: number) => ({
    day: '2026-12-11',
    at,
    decks: {
      d1: { n: '基本', left: 0, last: now - DAY },
      d2: { n: '和文英訳 応用', left: 12, last: now - DAY },
      old: { n: '古い', left: 5, last: now - 8 * DAY },
    },
  });
  it('この1週間に解いたデッキを、今日の報告なら残りつきで出す', () => {
    expect(cardRows({ wabun: report(now) }, now, dayStart, [])).toEqual([
      { key: 'wabun:d1', label: '和文英訳 基本', href: './wabun/', left: 0, done: true },
      { key: 'wabun:d2', label: '和文英訳 応用', href: './wabun/', left: 12, done: false },
    ]);
  });
  it('今日まだ報告がなければ残りは分からない', () => {
    const rows = cardRows({ wabun: report(dayStart - 1) }, now, dayStart, ['wabun:d2']);
    expect(rows).toEqual([{ key: 'wabun:d1', label: '和文英訳 基本', href: './wabun/', left: null, done: false }]);
  });
});

describe('machigaiRow', () => {
  const now = 1_000_000_000;
  it('期限の来たカードを数え、0なら済み', () => {
    expect(machigaiRow({ a: { s: { due: now - 1, lr: now - 10 } }, b: { s: { due: now + 1, lr: now - 10 } }, c: { bad: true } }, now, [])).toEqual({
      key: 'machigai',
      label: 'まちがいカード',
      href: '#/machigai',
      left: 1,
      done: false,
    });
    expect(machigaiRow({ b: { s: { due: now + 1, lr: now - 10 } } }, now, [])?.done).toBe(true);
  });
  it('1週間解いていない・外したなら出さない', () => {
    expect(machigaiRow({ a: { s: { due: 0, lr: now - 8 * 86400000 } } }, now, [])).toBeNull();
    expect(machigaiRow({ a: { s: { due: 0, lr: now } } }, now, ['machigai'])).toBeNull();
  });
});

describe('朝の案', () => {
  const raw = { day: '2026-12-11', items: ['東大  物理 2015', '数学を1題', '数学を1題', 3, ''], note: ' 化学は昨日やったので物理 ' };
  it('readOffer は形を整え、重複と文字列でないものを捨てる', () => {
    expect(readOffer(raw)).toEqual({ day: '2026-12-11', items: ['東大 物理 2015', '数学を1題'], mins: [null, null], note: '化学は昨日やったので物理' });
    expect(readOffer({ day: '2026-12-11', items: [] })).toBeNull();
    expect(readOffer({ items: ['a'] })).toBeNull();
    expect(readOffer({ day: 'x', items: Array.from({ length: 12 }, (_, i) => `案${i}`) })?.items).toHaveLength(8);
  });
  it('offerLeft は今日の案のうち、まだ答えていないものを返す', () => {
    const o = readOffer(raw)!;
    const sig = offerSig(o);
    expect(offerLeft(o, '2026-12-11', { sig: '', took: [], no: [], skip: false, fix: false })).toEqual(o.items);
    expect(offerLeft(o, '2026-12-12', { sig: '', took: [], no: [], skip: false, fix: false })).toEqual([]);
    expect(offerLeft(o, '2026-12-11', { sig, took: ['数学を1題'], no: [], skip: false, fix: false })).toEqual(['東大 物理 2015']);
    expect(offerLeft(o, '2026-12-11', { sig, took: [], no: [], skip: true, fix: false })).toEqual([]);
    // 同じ日に案が書き直されたら、もう一度出す
    expect(offerLeft(o, '2026-12-11', { sig: 'old', took: [], no: [], skip: true, fix: false })).toEqual(o.items);
    // 朝に決めたら、あとから届いた案も出さない
    expect(offerLeft(o, '2026-12-11', { sig: 'old', took: [], no: [], skip: false, fix: true })).toEqual([]);
  });
  it('matchKako は過去問セットの年度の名前と同じ案を、その年度にする', () => {
    expect(matchKako('東大 物理  2015', [set({})], byId)).toEqual({ set: 's1', u: '東大', y: 2015, label: '東大 物理 2015' });
    expect(matchKako('東大 物理 2030', [set({})], byId)).toBeNull();
  });
  it('合言葉は24字以上の英数字', () => {
    const c = newOfferCode();
    expect(c).toMatch(/^[0-9a-z]{24,}$/);
    expect(newOfferCode()).not.toBe(c);
  });
});

import {
  byPriority,
  fmtMins,
  historyLines,
  homeDigest,
  kakoOverview,
  makeSnap,
  matchCardKey,
  readMeta,
  readSnap,
  sumMins,
  kyotsuCandidates,
  kyotsuEntry,
  kyotsuProgress,
  matchKyotsu,
  readKyotsuSum,
  yearSpan,
} from '../src/today/logic';

describe('共通テスト過去問演習', () => {
  const sum = readKyotsuSum({
    day: '2026-12-11',
    items: [
      { k: 'd:p20', l: '共テ 物理 2020 本試（設問別）', u: '問', n: 20, t: 5, c: 1 },
      { k: 't:c25', l: '共テ 化学 2025 本試（通し）', u: '大問', n: 5, t: 5, c: 0 },
      { k: '', l: 'こわれた' },
    ],
  });
  it('まとめを読む（形の違うものは捨てる）', () => {
    expect(sum?.items.map((x) => [x.k, x.c])).toEqual([
      ['d:p20', true],
      ['t:c25', false],
    ]);
    expect(readKyotsuSum(null)).toBeNull();
  });
  it('候補は c のものだけ。リストにあれば出さない', () => {
    expect(kyotsuCandidates(sum, []).map((x) => x.k)).toEqual(['d:p20']);
    expect(kyotsuCandidates(sum, [kyotsuEntry(sum!.items[0])])).toEqual([]);
  });
  it('進み：今日のまとめなら今日の数、日が違えば0', () => {
    const e = kyotsuEntry(sum!.items[1]);
    expect(kyotsuProgress(sum, e, '2026-12-11')).toEqual({ done: 5, total: 5 });
    expect(kyotsuProgress(sum, e, '2026-12-12')).toEqual({ done: 0, total: 5 });
    expect(kyotsuProgress(null, e, '2026-12-11')).toEqual({ done: 0, total: 5 });
  });
  it('案の文が回の名前と同じなら、その回', () => {
    expect(matchKyotsu('共テ  物理 2020 本試（設問別）', sum)?.k).toBe('d:p20');
    expect(matchKyotsu('物理', sum)).toBeNull();
  });
  it('リストに保存した回を読み戻せる', () => {
    const e = kyotsuEntry(sum!.items[0]);
    expect(readDay({ items: [e] }).items).toEqual([e]);
  });
});

describe('毎朝の Claude に渡す要約', () => {
  it('年の並び', () => {
    expect(yearSpan([2009, 1998, 1999, 2000, 2003, 2026])).toBe('1998〜2000、2003、2009、2026');
  });
  it('過去問セットの進み具合', () => {
    const s = set({ a1: [at('2026-12-01')], a2: [at('2026-12-01')], b1: [at('2026-12-05')] });
    expect(kakoOverview([s], byId)).toEqual(['- 東大 物理：解いた年度 2014（1/3年度）、途中 2015、最後に解いた日 2026-12-05']);
  });
  it('今日やることと候補を書く', () => {
    const t = homeDigest({ day: '2026-12-11', rows: [{ label: '東大 物理 2015', sub: '1/2 大問', done: false }, { label: '試し', sub: '自分で書いた項目', done: true }], kako: ['東大 物理 2016'], kyotsu: ['共テ 物理 2020 本試（設問別）'], overview: [] });
    expect(t).toContain('- [ ] 東大 物理 2015（1/2 大問）');
    expect(t).toContain('- [x] 試し');
    expect(t).toContain('- 共テ 物理 2020 本試（設問別）');
    expect(t).not.toContain('過去問セットの進み具合');
  });
});

describe('目安と順番（朝に決めたもの）', () => {
  it('readOffer は目安を案と同じ並びにそろえる（重複を捨てた分もずらさない）', () => {
    const o = readOffer({ day: 'd', items: ['A', 'B', 'A', 7, 'C', 'D'], mins: [30, 0, 99, 99, 600, 'x'] })!;
    expect(o.items).toEqual(['A', 'B', 'C', 'D']);
    expect(o.mins).toEqual([30, null, 480, null]);
    expect(readOffer({ day: 'd', items: ['A'], mins: 'bad' })?.mins).toEqual([null]);
  });
  it('readDay は目安・順番・写しを読み、形の違うものを捨てる', () => {
    const d = readDay({
      meta: { a: { m: 44.6, p: 2 }, b: { m: -3, p: 0 }, c: 'x', e: { p: 1.5 }, f: { m: 9999 } },
      snap: [{ l: '英作文', d: true, m: 20, p: 1 }, { l: '' }, 3, { l: '数学', m: 0, p: 200 }],
      off: { sig: 's', took: [], no: [], skip: false, fix: true },
    });
    expect(d.meta).toEqual({ a: { m: 45, p: 2 }, f: { m: 480 } });
    expect(d.snap).toEqual([{ l: '英作文', d: true, m: 20, p: 1 }, { l: '数学', d: false }]);
    expect(d.off.fix).toBe(true);
    expect(readMeta(null)).toEqual({});
    expect(readSnap(Array.from({ length: 40 }, (_, i) => ({ l: `x${i}` })))).toHaveLength(30);
  });
  it('byPriority は順番のある行を先に、ほかは元の順', () => {
    const rows = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }];
    expect(byPriority(rows, { c: { p: 1 }, a: { p: 2 }, d: { m: 30 } }).map((r) => r.key)).toEqual(['c', 'a', 'b', 'd']);
    expect(byPriority(rows, {}).map((r) => r.key)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('sumMins は目安のある行だけを足し、済んでいない分も出す', () => {
    expect(sumMins([{ done: true, mins: 30 }, { done: false, mins: 45 }, { done: false }])).toEqual({ total: 75, left: 45, counted: 2 });
    expect(sumMins([])).toEqual({ total: 0, left: 0, counted: 0 });
  });
  it('fmtMins', () => {
    expect(fmtMins(45)).toBe('45分');
    expect(fmtMins(60)).toBe('1時間');
    expect(fmtMins(195)).toBe('3時間15分');
    expect(fmtMins(0)).toBe('0分');
  });
  it('matchCardKey は暗記カードの行の名前と同じ案を、その行にする', () => {
    const rows = [{ key: 'wabun:a', label: '和文英訳 東大' }];
    expect(matchCardKey(' 和文英訳  東大 ', rows)).toBe('wabun:a');
    expect(matchCardKey('和文英訳', rows)).toBeNull();
  });
  it('makeSnap は行の名前・済み・目安・順番を写す', () => {
    expect(makeSnap([{ label: 'A', done: true, mins: 30, p: 1 }, { label: 'B', done: false }])).toEqual([{ l: 'A', d: true, m: 30, p: 1 }, { l: 'B', d: false }]);
  });
  it('historyLines は新しい日から、済みと目安を書く', () => {
    const t = historyLines([
      { day: '2026-12-09', rows: [{ label: '古い日', sub: '', done: true }] },
      { day: '2026-12-10', rows: [{ label: '化学', sub: '', done: true, mins: 60 }, { label: '英作文', sub: '', done: false, mins: 30 }] },
      { day: '2026-12-08', rows: [] },
    ]);
    expect(t).toEqual([
      '- 2026-12-10：1/2 済み（目安 1時間30分、済んでいない分 30分）',
      '  - [x] 化学（目安 1時間）',
      '  - [ ] 英作文（目安 30分）',
      '- 2026-12-09：1/1 済み',
      '  - [x] 古い日',
    ]);
  });
  it('homeDigest は目標を先頭に、順番と目安、前の日までの記録を書く', () => {
    const t = homeDigest({
      day: '2026-12-11',
      rows: [{ label: '化学', sub: '自分で書いた項目', done: false, mins: 90, p: 1 }],
      kako: [],
      kyotsu: [],
      overview: [],
      goal: '  化学の有機を12月末までに仕上げたい  ',
      history: ['- 2026-12-10：0/1 済み'],
    });
    expect(t.startsWith('# 本人が書いた要望（長期の目標・仕上げたいこと・案への希望）\n\n化学の有機を12月末までに仕上げたい\n')).toBe(true);
    expect(t).toContain('- [ ] 化学（自分で書いた項目） ／ 順番 1・目安 1時間30分');
    expect(t).toContain('## 前の日までの今日やること');
    expect(t).toContain('- 2026-12-10：0/1 済み');
    expect(homeDigest({ day: 'd', rows: [], kako: [], kyotsu: [], overview: [], goal: '  ' })).not.toContain('長期の目標');
  });
  it('kakoOverview は記録の時間から、大問1つと1年度の平均を出す', () => {
    const tt = (d: string, t: number): Attempt => ({ p: 20, d, t, m: '' });
    // 2014 は2題とも時間あり（20分＋40分＝1年度60分）、2015 は1題だけ（年度の平均には入れない）
    const s = set({ a1: [tt('2026-12-01', 1200)], a2: [tt('2026-12-01', 2400)], b1: [tt('2026-12-05', 1800)] });
    expect(kakoOverview([s], byId)).toEqual([
      '- 東大 物理：解いた年度 2014（1/3年度）、途中 2015、最後に解いた日 2026-12-05、かかった時間の平均 大問1つ 30分（3回）・1年度 1時間（1年度）',
    ]);
  });
});

import { DAY_CAP, autoKind, dayKind, jpHolidays, kindLines, readKinds, setKind, shortDay } from '../src/today/logic';

describe('平日と休日（目安の合計の上限）', () => {
  it('2026年・2027年の祝日（振替休日・国民の休日を含む）', () => {
    expect([...jpHolidays(2026)].sort()).toEqual([
      '2026-01-01', '2026-01-12', '2026-02-11', '2026-02-23', '2026-03-20', '2026-04-29', '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06',
      '2026-07-20', '2026-08-11', '2026-09-21', '2026-09-22', '2026-09-23', '2026-10-12', '2026-11-03', '2026-11-23',
    ]);
    const y27 = jpHolidays(2027);
    expect(y27.has('2027-03-21')).toBe(true);
    expect(y27.has('2027-03-22')).toBe(true);
    expect(y27.has('2027-01-11')).toBe(true);
    expect(y27.size).toBe(17);
  });
  it('土日・祝日は休日、本人が選んだ日はそれに従う', () => {
    expect(autoKind('2026-12-11')).toBe('w');
    expect(autoKind('2026-12-12')).toBe('h');
    expect(autoKind('2027-01-11')).toBe('h');
    expect(dayKind('2026-12-24', { '2026-12-24': 'h' })).toBe('h');
    expect(dayKind('2026-12-12', { '2026-12-12': 'w' })).toBe('w');
    expect(DAY_CAP).toEqual({ w: 480, h: 960 });
    expect(shortDay('2026-12-12')).toBe('12/12（土）');
  });
  it('選んだ日は自動と同じなら消し、過ぎた日は捨てる', () => {
    expect(setKind({ '2026-12-01': 'h', '2026-12-24': 'h' }, '2026-12-12', 'h', '2026-12-11')).toEqual({ '2026-12-24': 'h' });
    expect(setKind({}, '2026-12-14', 'h', '2026-12-11')).toEqual({ '2026-12-14': 'h' });
    expect(setKind({ '2026-12-14': 'h' }, '2026-12-14', 'w', '2026-12-11')).toEqual({});
    expect(readKinds({ '2026-12-14': 'h', bad: 'h', '2026-12-15': 'x' })).toEqual({ '2026-12-14': 'h' });
    expect(readKinds(null)).toEqual({});
  });
  it('要約に今日から8日分の平日・休日と上限を書く', () => {
    const l = kindLines('2026-12-11', { '2026-12-14': 'h' });
    expect(l).toHaveLength(8);
    expect(l[0]).toBe('- 2026-12-11（金）：平日（上限 8時間）');
    expect(l[1]).toBe('- 2026-12-12（土）：休日（上限 16時間）');
    expect(l[3]).toBe('- 2026-12-14（月）：休日（上限 16時間）（本人が選んだ）');
    const t = homeDigest({ day: '2026-12-11', rows: [], kako: [], kyotsu: [], overview: [], kinds: l });
    expect(t).toContain('# 平日と休日');
    expect(t).toContain('- 2026-12-12（土）：休日');
  });
});

import { daiText, isKyOfferText, isKyRedo, KY_LABEL, kyQuota, kyotsuPlan, kyotsuState, matchKyRedo, type KyotsuEntry } from '../src/today/logic';

describe('共通テスト：入れた時間に見合う大問数', () => {
  const ds = [
    { n: 1, m: 15, w: false, t: false },
    { n: 2, m: 12, w: false, t: false },
    { n: 3, m: 20, w: false, t: false },
    { n: 4, m: 13, w: false, t: false },
  ];
  it('目安を足して、時間の1割増しまでに収まる大問（少なくとも1つ）', () => {
    expect(kyotsuPlan(ds, 30)).toEqual([1, 2]);
    expect(kyotsuPlan(ds, 45)).toEqual([1, 2, 3]);
    expect(kyotsuPlan(ds, 60)).toEqual([1, 2, 3, 4]);
    expect(kyotsuPlan(ds, 5)).toEqual([1]);
  });
  it('前に解いた大問はあとに回す。今日解いた大問は先の組に残るので、選ぶ大問は変わらない', () => {
    const d2 = ds.map((d) => (d.n <= 2 ? { ...d, w: true } : d));
    expect(kyotsuPlan(d2, 35)).toEqual([3, 4]);
    const d3 = d2.map((d) => (d.n === 3 ? { ...d, w: true, t: true } : d));
    expect(kyotsuPlan(d3, 35)).toEqual([3, 4]);
  });
  it('大問の番号の書き方', () => {
    expect(daiText([3, 1, 2])).toBe('第1〜3問');
    expect(daiText([1, 3])).toBe('第1・3問');
    expect(daiText([2])).toBe('第2問');
  });
  it('時間を入れると、その数を今日解いたら済み。まとめの日が今日でなければ今日は0', () => {
    const sum = readKyotsuSum({ day: '2026-12-11', items: [{ k: 'd:c21', l: '共テ 化学 2021 本試（設問別）', u: '問', n: 30, t: 9, c: 1, ds: ds.map((d) => ({ ...d, w: d.n <= 2 ? 1 : 0, t: d.n <= 2 ? 1 : 0 })) }] });
    const e: KyotsuEntry = { id: 'kt:d:c21', k: 'kyotsu', key: 'd:c21', label: '共テ 化学 2021 本試（設問別）', u: '問', n: 30, mins: 30 };
    expect(kyotsuState(sum, e, '2026-12-11')).toMatchObject({ plan: [1, 2], need: 2, done: 2, isDone: true });
    expect(kyotsuState(sum, { ...e, mins: 60 }, '2026-12-11')).toMatchObject({ need: 4, done: 2, isDone: false });
    expect(kyotsuState(sum, e, '2026-12-12')).toMatchObject({ done: 0, isDone: false });
  });
  it('時間がない・大問ごとの記録がないときは、今までどおり回の全部で済み', () => {
    const sum = readKyotsuSum({ day: '2026-12-11', items: [{ k: 't:p25', l: '共テ 物理 2025 本試（通し）', u: '大問', n: 4, t: 4, c: 0 }] });
    const e: KyotsuEntry = { id: 'kt:t:p25', k: 'kyotsu', key: 't:p25', label: 'x', u: '大問', n: 4, mins: 30 };
    expect(kyotsuState(sum, e, '2026-12-11')).toMatchObject({ plan: null, noDs: true, isDone: true });
  });
  it('解き直し：並びの上から時間に見合う数。今日解き直した数がそこまで届いたら済み（どの問でもよい）', () => {
    const rd = (t: number[]) => readKyotsuSum({ day: '2026-12-11', items: [{ k: 'r:geo', l: '共テ 地理総合，地理探究（解き直し）', u: '問', n: 4, t: t.length, c: 1, ds: [5, 9, 12, 20].map((n) => ({ n, m: 2, w: 0, t: t.includes(n) ? 1 : 0 })) }] });
    const e: KyotsuEntry = { id: 'kt:r:geo', k: 'kyotsu', key: 'r:geo', label: '共テ 地理総合，地理探究（解き直し）', u: '問', n: 4, mins: 5 };
    expect(kyotsuState(rd([12]), e, '2026-12-11')).toMatchObject({ plan: [5, 9], need: 2, done: 1, isDone: false });
    expect(kyotsuState(rd([12, 20]), e, '2026-12-11')).toMatchObject({ need: 2, done: 2, isDone: true });
    expect(isKyRedo('r:geo')).toBe(true);
    expect(isKyRedo('d:c21')).toBe(false);
    expect(KY_LABEL.test('共テ 国語（解き直し）')).toBe(true);
  });
  it('案の行：自由な文の共テの解き直しは、科目が1つに決まればその解き直し。時間に見合うノルマの文', () => {
    const sum = readKyotsuSum({
      day: '2026-12-11',
      items: [
        { k: 'r:geo', l: '共テ 地理総合，地理探究（解き直し）', u: '問', n: 3, t: 0, c: 1, ds: [1, 4, 8].map((n) => ({ n, m: 10, w: 0, t: 0 })) },
        { k: 'r:jp', l: '共テ 国語（解き直し）', u: '大問', n: 2, t: 0, c: 1, ds: [2, 30].map((n) => ({ n, m: 20, w: 0, t: 0 })) },
        { k: 'r:ph', l: '共テ 物理（解き直し）', u: '問', n: 1, t: 0, c: 1, ds: [{ n: 5, m: 3, w: 0, t: 0 }] },
        { k: 'd:c21', l: '共テ 化学 2021 本試（設問別）', u: '問', n: 30, t: 0, c: 1, ds: [1, 2, 3].map((n) => ({ n, m: 10, w: 0, t: 0 })) },
      ],
    });
    expect(matchKyRedo('共テ地理の解き直し（今日の76問、自然災害・防災から優先）', sum)?.k).toBe('r:geo');
    expect(matchKyRedo('共テ国語・物理の解き直し（国語3大問・物理4問）', sum)).toBeNull();
    expect(matchKyRedo('東大 地理の解き直し', sum)).toBeNull();
    expect(isKyOfferText('共テ国語・物理の解き直し', sum)).toBe(true);
    expect(isKyOfferText('共テ 化学 2021 本試（設問別）', sum)).toBe(true);
    expect(isKyOfferText('東大 化学 2014', sum)).toBe(false);
    expect(kyQuota(sum, sum!.items[0], 30, '2026-12-11')).toBe('3問');
    expect(kyQuota(sum, sum!.items[1], 20, '2026-12-11')).toBe('1大問');
    expect(kyQuota(sum, sum!.items[3], 20, '2026-12-11')).toBe('第1〜2問（2大問）');
  });
  it('入れた時間は保存した形から読み戻せる', () => {
    const d = readDay({ items: [{ id: 'kt:d:c21', k: 'kyotsu', key: 'd:c21', label: 'x', u: '問', n: 30, mins: 45 }, { id: 'kt:d:c22', k: 'kyotsu', key: 'd:c22', label: 'y', u: '問', n: 30 }] });
    expect(d.items[0]).toMatchObject({ mins: 45 });
    expect('mins' in d.items[1]).toBe(false);
  });
});

import { deckLines, kakoTried, usedDeckKeys } from '../src/today/logic';

describe('使ったことのある教材だけを要約に（2026-12-12「履歴に一回も出てないようなやつは入れない」）', () => {
  const DAY = 86_400_000;
  const now = 100 * DAY;
  const dayStart = now - 2 * 3600000;
  const reports = {
    wabun: {
      day: '2026-12-12',
      at: now,
      decks: {
        a: { n: '鉄壁 英和', left: 12, last: now - DAY },
        b: { n: '鉄壁 和英', left: 40, last: 0 },
        c: { n: '和文英訳 東大', left: 0, last: now - 20 * DAY },
      },
    },
    chiri: { day: '2026-12-01', at: now - 11 * DAY, decks: { g: { n: '系統地理', left: 3, last: now - 11 * DAY } } },
  };
  it('解いた記録のあるセットと大学だけ', () => {
    expect([...kakoTried([set({})], byId)]).toEqual([]);
    expect([...kakoTried([set({ b1: [at('2026-12-05')], c1: [] })], byId)]).toEqual(['s1:東大']);
  });
  it('一度でも解いたデッキのキー（まだ1枚も解いていないデッキは入れない）', () => {
    expect(usedDeckKeys(reports)).toEqual(['wabun:a', 'wabun:c', 'chiri:g']);
  });
  it('使ったことのある暗記カードの行：最近解いた順、名前は今日やることの行と同じ、今日の報告なら残りつき', () => {
    const day = (t: number) => `d${Math.floor(t / DAY)}`;
    expect(deckLines(reports, dayStart, day, { last: now - 2 * DAY, left: 4 })).toEqual([
      '- 和文英訳 鉄壁 英和（最後に解いた日 d99、今日の残り 12枚）',
      '- まちがいカード（最後に解いた日 d98、今日の残り 4枚）',
      '- 系統地理（最後に解いた日 d89）',
      '- 和文英訳 東大（最後に解いた日 d80、今日の残り 0枚）',
    ]);
    expect(deckLines({}, dayStart, day, null)).toEqual([]);
  });
  it('この1週間に解いていないデッキも、使ったことがあれば案から行にできる', () => {
    const rows = cardRows(reports, now, dayStart, [], usedDeckKeys(reports));
    expect(matchCardKey('和文英訳 東大', rows)).toBe('wabun:c');
    expect(matchCardKey('和文英訳 鉄壁 和英', rows)).toBeNull();
  });
  it('要約に使ったことのある暗記カードの節（渡したときだけ）', () => {
    const t = homeDigest({ day: 'd', rows: [], kako: [], kyotsu: [], overview: [], decks: ['- 和文英訳 鉄壁 英和（最後に解いた日 d99）'] });
    expect(t).toContain('## 使ったことのある暗記カード');
    expect(t).toContain('- 和文英訳 鉄壁 英和（最後に解いた日 d99）');
    expect(homeDigest({ day: 'd', rows: [], kako: [], kyotsu: [], overview: [], decks: [] })).toContain('使ったことのある暗記カード（この名前のまま案に書くと、今日やることのその行になります。ここにないデッキはまだ1枚も解いていません）\n- なし');
    expect(homeDigest({ day: 'd', rows: [], kako: [], kyotsu: [], overview: [] })).not.toContain('使ったことのある暗記カード');
  });
});

describe('deckLabel', () => {
  it('名前に教材名がなければ頭に付ける。精選漢文のデッキは付けない（古漢系暗記カード・2026-12-13）', () => {
    expect(deckLabel('kobun330', '古文単語330', '古文単語330 日本語訳')).toBe('古文単語330 日本語訳');
    expect(deckLabel('kobun330', '古文単語330', '精選漢文 句形')).toBe('精選漢文 句形');
    expect(deckLabel('wabun', '和文英訳', '東大過去問')).toBe('和文英訳 東大過去問');
  });
  it('画面では、和文英訳の問題でない英語のデッキの頭を「英語」にする（保存する名前・案の名前は変えない。2026-12-28）', () => {
    const label = (n: string) => deckLabel('wabun', '和文英訳', n);
    expect(['鉄壁 英和', '鉄壁 和英', '和訳表現', '英訳表現', '自由英作文', '鉄緑テーマ英作', '東大過去問'].map((n) => shownName(label(n)))).toEqual([
      '英語 鉄壁 英和',
      '英語 鉄壁 和英',
      '英語 和訳表現',
      '英語 英訳表現',
      '英語 自由英作文',
      '和文英訳 鉄緑テーマ英作',
      '和文英訳 東大過去問',
    ]);
    expect(label('鉄壁 英和')).toBe('和文英訳 鉄壁 英和');
    // 自分で書いた項目や、ほかの教材はそのまま
    for (const t of ['和文英訳 3題', '東大 物理 2016', '古文単語330 日本語訳']) expect(shownName(t)).toBe(t);
  });
});

describe('共通テストの項目を1行にまとめる（2026-12-13）', () => {
  it('済みの数・入れた時間の合計・いちばん前の順番', () => {
    const g = kyotsuLine([
      { done: true, mins: 30, p: 3 },
      { done: false, p: 1 },
      { done: false, mins: 45 },
    ]);
    expect(g).toMatchObject({ done: 1, total: 3, allDone: false, mins: 75, p: 1 });
    expect(g.sub).toBe('1/3 済み ・ ノルマと時間は共通テスト過去問演習で');
  });
  it('全部済みなら済み、時間がなければ目安なし', () => {
    const g = kyotsuLine([{ done: true }, { done: true }]);
    expect(g.allDone).toBe(true);
    expect(g.mins).toBeUndefined();
    expect(g.p).toBeUndefined();
  });
  it('最初の共通テストの行の位置に1行だけ置き、ほかの行の並びは変えない', () => {
    const rows = ['a', 'k1', 'b', 'k2', 'c'];
    const out = mergeRows(rows, (r) => r.startsWith('k'), (ky) => `ky(${ky.join(',')})`);
    expect(out).toEqual(['a', 'ky(k1,k2)', 'b', 'c']);
  });
  it('共通テストの行がなければそのまま', () => {
    const rows = ['a', 'b'];
    expect(mergeRows(rows, () => false, () => 'x')).toBe(rows);
  });
});

import { decidedOff, offerLeft as offerLeft2, offerSig as offerSig2, readDay as readDay2, readOffer as readOffer2 } from '../src/today/logic';

describe('共通テスト側で案の一部に答えたあと（2026-12-13〜。off.no）', () => {
  const o = readOffer2({ day: '2026-12-13', items: ['和文英訳 東大', '共テ 2020 本試 国語（大問別）', '共テ 地理（解き直し）', '東大 物理 2016'] })!;
  const sig = offerSig2(o);
  const prev = readDay2({ off: { sig, took: ['共テ 2020 本試 国語（大問別）'], no: ['共テ 地理（解き直し）'], skip: false, fix: false } }).off;
  it('readDay は no を読む。答えた共テの行はここの案から消える', () => {
    expect(prev.no).toEqual(['共テ 地理（解き直し）']);
    expect(offerLeft2(o, '2026-12-13', prev)).toEqual(['和文英訳 東大', '東大 物理 2016']);
  });
  it('ここで決めると、共テ側の○×も残して fix。順番は○にした案全部を案の順に', () => {
    const d = decidedOff(o, prev, ['東大 物理 2016'], ['和文英訳 東大']);
    expect(d.off).toEqual({ sig, took: ['共テ 2020 本試 国語（大問別）', '東大 物理 2016'], no: ['共テ 地理（解き直し）', '和文英訳 東大'], skip: false, fix: true });
    expect(d.order).toEqual(['共テ 2020 本試 国語（大問別）', '東大 物理 2016']);
    expect(d.before).toEqual(['共テ 2020 本試 国語（大問別）']);
  });
  it('案が書き直されていたら、前の○×は使わない', () => {
    const d = decidedOff(o, { ...prev, sig: 'old' }, ['和文英訳 東大'], []);
    expect(d.off.took).toEqual(['和文英訳 東大']);
    expect(d.off.no).toEqual([]);
    expect(d.before).toEqual([]);
  });
});

describe('共テ専用の案への返事（koff）は読んでそのまま持つ（2026-12-13〜）', () => {
  it('koff があれば off と同じ形で読み、なければ欄を作らない', async () => {
    const { readDay: rd } = await import('../src/today/logic');
    const d = rd({ items: [], koff: { sig: 's', took: ['a', 'a', 1], no: ['b'], skip: false, fix: true } });
    expect(d.koff).toEqual({ sig: 's', took: ['a'], no: ['b'], skip: false, fix: true });
    expect('koff' in rd({ items: [] })).toBe(false);
  });
});
