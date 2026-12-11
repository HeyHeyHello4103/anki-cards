import { describe, expect, it } from 'vitest';
import type { Attempt, Item, KSet } from '../src/kakoset/logic';
import {
  cardRows,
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
    expect(d.off).toEqual({ sig: '', took: [], skip: false });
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
    expect(readOffer(raw)).toEqual({ day: '2026-12-11', items: ['東大 物理 2015', '数学を1題'], note: '化学は昨日やったので物理' });
    expect(readOffer({ day: '2026-12-11', items: [] })).toBeNull();
    expect(readOffer({ items: ['a'] })).toBeNull();
    expect(readOffer({ day: 'x', items: Array.from({ length: 12 }, (_, i) => `案${i}`) })?.items).toHaveLength(8);
  });
  it('offerLeft は今日の案のうち、まだ答えていないものを返す', () => {
    const o = readOffer(raw)!;
    const sig = offerSig(o);
    expect(offerLeft(o, '2026-12-11', { sig: '', took: [], skip: false })).toEqual(o.items);
    expect(offerLeft(o, '2026-12-12', { sig: '', took: [], skip: false })).toEqual([]);
    expect(offerLeft(o, '2026-12-11', { sig, took: ['数学を1題'], skip: false })).toEqual(['東大 物理 2015']);
    expect(offerLeft(o, '2026-12-11', { sig, took: [], skip: true })).toEqual([]);
    // 同じ日に案が書き直されたら、もう一度出す
    expect(offerLeft(o, '2026-12-11', { sig: 'old', took: [], skip: true })).toEqual(o.items);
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
  homeDigest,
  kakoOverview,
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
