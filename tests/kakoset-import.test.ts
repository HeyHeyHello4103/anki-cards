import { describe, expect, it } from 'vitest';
import { mapMarks, normLabel, parseImport, planImport, sameAttempt, toAttempt, type ImportRec } from '../src/kakoset/importRecs';
import type { Item, KSet } from '../src/kakoset/logic';

// 過去問セットへの記録の取り込み（#/sets/import。docs/KAKOSET.md）
const mk = (id: string, s: string, y: number, n: number, q?: string[], u = '東大'): Item => ({
  id,
  u,
  s,
  y,
  n,
  lab: `第${n}問`,
  t: `${s}${y}の${n}`,
  an: true,
  sol: true,
  b: null,
  ...(q ? { q } : {}),
});

const items: Item[] = [
  mk('c01-1', '化学', 2001, 1, ['Ⅰア', 'Ⅰイ', 'Ⅱウ']),
  mk('c01-2', '化学', 2001, 2),
  mk('c01-3', '化学', 2001, 3),
  mk('c02-1', '化学', 2002, 1),
  mk('c02-2', '化学', 2002, 2),
  mk('c02-3', '化学', 2002, 3),
  mk('c00-1', '化学', 2000, 1),
  mk('p12-1', '物理', 2012, 1, ['問1', '問2']),
  mk('m99-2', '数学', 1999, 2, ['(1)', '(2)']),
  mk('k01-1', '化学', 2001, 1, undefined, '京大'),
];

const rec = (x: Partial<ImportRec> = {}): ImportRec => ({
  id: 'chem-2001-q1',
  s: '化学',
  y: 2001,
  n: 1,
  got: 15,
  max: 20,
  d: '2026-11-18',
  min: 25.4,
  tags: ['単位換算ミス', '計算ミス'],
  rows: [
    ['Ⅰア', '○'],
    ['Ⅰイ', '×'],
    ['Ⅱウ', '△'],
    ['余白', ''],
  ],
  ...x,
});

const set = (x: Partial<KSet> = {}): KSet => ({
  id: 'S1',
  name: '東大 化学',
  full: 20,
  cond: { u: ['東大'], s: '化学', y0: 2001, y1: 2002, n: [1, 2, 3], kw: '' },
  ids: ['c01-1', 'c01-2', 'c01-3', 'c02-1', 'c02-2', 'c02-3'],
  skip: [],
  rec: {},
  redo: [],
  createdAt: 0,
  updatedAt: 0,
  ...x,
});

describe('parseImport', () => {
  it('演習記録のコードを読む', () => {
    const text = JSON.stringify({ kind: 'enshu-kako', v: 1, recs: [{ id: 'a', s: '化学', y: 2001, n: 1, got: 15, max: 20, d: '2026-11-18', min: 25.4, tags: ['x'], rows: [['ア', '○']] }] });
    const [r] = parseImport(`  ${text}\n`);
    expect(r).toMatchObject({ s: '化学', y: 2001, n: 1, got: 15, max: 20, d: '2026-11-18', min: 25.4, tags: ['x'], rows: [['ア', '○']] });
  });
  it('なくてもよいところは空にする', () => {
    const [r] = parseImport(JSON.stringify({ kind: 'enshu-kako', recs: [{ s: '数学', y: 1999, n: 2, got: 20, d: '2026-11-18' }] }));
    expect(r).toMatchObject({ max: 20, min: null, tags: [], rows: [] });
  });
  it('読めないコードは、どこが悪いかを言う', () => {
    expect(() => parseImport('abc')).toThrow('コードを読めませんでした');
    expect(() => parseImport('{"kind":"other","recs":[]}')).toThrow('演習記録のコードではない');
    expect(() => parseImport('{"kind":"enshu-kako","recs":[]}')).toThrow('記録が入っていません');
    expect(() => parseImport('{"kind":"enshu-kako","recs":[{"s":"化学","y":2001,"n":1,"got":25,"max":20,"d":"2026-11-18"}]}')).toThrow('点数');
    expect(() => parseImport('{"kind":"enshu-kako","recs":[{"s":"化学","y":2001,"n":1,"got":5,"d":"11/18"}]}')).toThrow('日付');
  });
});

describe('設問の名前を合わせる', () => {
  it('全角・半角、Ⅰ と I、かっこをそろえる', () => {
    expect(normLabel('Ⅰ（1）')).toBe(normLabel('I(1)'));
    expect(normLabel('問 １')).toBe(normLabel('問1'));
  });
  it('全部合えば羅針盤の名前で、△ は × にして partial に出す', () => {
    const { q, partial } = mapMarks(rec().rows, ['Ⅰア', 'Ⅰイ', 'Ⅱウ']);
    expect(q).toEqual({ Ⅰア: 'o', Ⅰイ: 'x', Ⅱウ: 'x' });
    expect(partial).toEqual(['Ⅱウ']);
  });
  it('頭の Ⅰ・Ⅱ がない名前にも、1つに決まれば合わせる', () => {
    expect(mapMarks([['Ⅰア', '○'], ['Ⅱイ', '×']], ['ア', 'イ']).q).toEqual({ ア: 'o', イ: 'x' });
  });
  it('1つでも合わないか、2つが同じ名前になるなら、演習記録の名前のまま', () => {
    expect(mapMarks([['I(1)', '○'], ['II(1)', '×']], ['(1)', '(2)']).q).toEqual({ 'I(1)': 'o', 'II(1)': 'x' });
    expect(mapMarks([['全体', '○']], ['(1)', '(2)']).q).toEqual({ 全体: 'o' });
  });
});

describe('toAttempt', () => {
  it('点数・日付・時間（秒）・メモ（間違いの種類と △）・○×', () => {
    expect(toAttempt(rec(), ['Ⅰア', 'Ⅰイ', 'Ⅱウ'])).toEqual({
      p: 15,
      d: '2026-11-18',
      t: 1524,
      m: '単位換算ミス・計算ミス ／ △ Ⅱウ',
      q: { Ⅰア: 'o', Ⅰイ: 'x', Ⅱウ: 'x' },
    });
  });
  it('満点が20点でなければ20点に直し、元の点をメモに残す。時間がなければ null', () => {
    const a = toAttempt(rec({ got: 33, max: 40, min: null, tags: [], rows: [] }), ['全体']);
    expect(a).toEqual({ p: 16.5, d: '2026-11-18', t: null, m: '元の点 33/40' });
  });
});

describe('planImport', () => {
  const recs = [
    rec(),
    rec({ id: 'chem-2002-q1', y: 2002, n: 1, got: 18, d: '2026-11-17', rows: [] }),
    rec({ id: 'chem-2002-q1b', y: 2002, n: 1, got: 20, d: '2026-11-20', rows: [] }),
    rec({ id: 'chem-1998-q1', y: 1998, n: 1 }),
    rec({ id: 'phys-2012-q1', s: '物理', y: 2012, n: 1, got: 20, rows: [['問1', '○'], ['問2', '○']] }),
    rec({ id: 'kagaku', s: '科学大', y: 2010, n: 1 }),
  ];

  it('科目ごとに新しいセットを作る（年度は記録のいちばん古い年度から羅針盤のいちばん新しい年度まで、大問は全部）', () => {
    const plan = planImport(items, recs, []);
    expect(plan.subjects.map((p) => p.name)).toEqual(['東大 物理', '東大 化学']);
    const chem = plan.subjects.find((p) => p.s === '化学')!;
    expect(chem.set).toBeNull();
    expect(chem.cond).toEqual({ u: ['東大'], s: '化学', y0: 2001, y1: 2002, n: [1, 2, 3], kw: '' });
    expect(chem.addIds.sort()).toEqual(['c01-1', 'c01-2', 'c01-3', 'c02-1', 'c02-2', 'c02-3']);
    expect(chem.rec['c02-1'].map((a) => a.p)).toEqual([18, 20]);
    expect(chem.rec['c01-1'][0].q).toEqual({ Ⅰア: 'o', Ⅰイ: 'x', Ⅱウ: 'x' });
    expect(chem).toMatchObject({ added: 3, dup: 0, problems: 2, years: [2001, 2002] });
    expect(plan.missing.map((r) => r.id)).toEqual(['chem-1998-q1']);
    expect(plan.other.map((r) => r.id)).toEqual(['kagaku']);
  });

  it('同じ名前のセットがあれば、足りない問題と新しい記録だけ足す（同じ記録は二重にしない。記録は日付順）', () => {
    const old = set({
      ids: ['c01-1', 'c02-1'],
      rec: { 'c02-1': [{ p: 18, d: '2026-11-17', t: 1524, m: '' }, { p: 12, d: '2026-12-01', t: null, m: 'サイトで記録' }] },
    });
    const plan = planImport(items, recs.filter((r) => r.s === '化学'), [old]);
    const chem = plan.subjects[0];
    expect(chem.set?.id).toBe('S1');
    expect(chem.addIds.sort()).toEqual(['c01-2', 'c01-3', 'c02-2', 'c02-3']);
    expect(chem).toMatchObject({ added: 2, dup: 1 });
    expect(chem.rec['c02-1'].map((a) => a.d)).toEqual(['2026-11-17', '2026-11-20', '2026-12-01']);
  });

  it('同じ名前のセットが何個かあれば、東大だけ・キーワードなしのセットに足す（年度なしの名前で重なっても別のセットに入らない）', () => {
    const kw = set({ id: 'KW', cond: { u: ['東大'], s: '化学', y0: 2001, y1: 2002, n: [1, 2, 3], kw: '平衡' }, ids: ['c01-1', 'c01-2', 'c01-3', 'c02-1', 'c02-2', 'c02-3', 'x'] });
    const mix = set({ id: 'MIX', cond: { u: ['東大', '京大'], s: '化学', y0: 2001, y1: 2002, n: [1, 2, 3], kw: '' } });
    const plain = set({ id: 'PLAIN', ids: ['c01-1'] });
    expect(planImport(items, recs, [kw, mix, plain]).subjects.find((p) => p.s === '化学')!.set?.id).toBe('PLAIN');
    // 東大だけのセットが2つなら問題の多いほう
    const big = set({ id: 'BIG' });
    expect(planImport(items, recs, [plain, big]).subjects.find((p) => p.s === '化学')!.set?.id).toBe('BIG');
  });
  it('全部取り込みずみなら、書きかえる記録はない', () => {
    const first = planImport(items, [recs[0]], []).subjects[0];
    const again = planImport(items, [recs[0]], [set({ rec: first.rec })]).subjects[0];
    expect(again).toMatchObject({ added: 0, dup: 1, addIds: [] });
    expect(again.rec).toEqual({});
  });

  it('同じ記録かは日付・点数・時間で見る', () => {
    expect(sameAttempt({ p: 15, d: '2026-11-18', t: 60, m: 'a' }, { p: 15, d: '2026-11-18', t: 60, m: 'b' })).toBe(true);
    expect(sameAttempt({ p: 15, d: '2026-11-18', t: 60, m: '' }, { p: 15, d: '2026-11-18', t: null, m: '' })).toBe(false);
  });
});
