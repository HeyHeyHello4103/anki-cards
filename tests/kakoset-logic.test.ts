import { describe, expect, it } from 'vitest';
import {
  colAverages,
  daiList,
  defaultFull,
  defaultName,
  yearName,
  fmtTime,
  gridOf,
  isWeak,
  matches,
  mergeCond,
  renamedAfterAdd,
  autoName,
  fixedName,
  newMatches,
  shade,
  statsOf,
  questionsFor,
  scoreFromMarks,
  rowTotal,
  subjectsFor,
  suggestions,
  summary,
  univList,
  validScore,
  yearBounds,
  type Item,
  type KSet,
  type SetsData,
} from '../src/kakoset/logic';

// 過去問セット（#/sets。docs/KAKOSET.md）の計算
const mk = (id: string, u: string, s: string, y: number, n: number, extra: Partial<Item> = {}): Item => ({
  id,
  u,
  s,
  y,
  n,
  lab: `第${n}問`,
  t: `${u}${y}の${n}`,
  an: true,
  sol: true,
  b: null,
  ...extra,
});
const items: Item[] = [
  mk('t19-1', '東大', '物理', 2019, 1),
  mk('t19-2', '東大', '物理', 2019, 2, { t: 'コンデンサーと交流', kw: ['誘電体'] }),
  mk('t19-3', '東大', '物理', 2019, 3),
  mk('t20-1', '東大', '物理', 2020, 1),
  mk('t20-2', '東大', '物理', 2020, 2),
  mk('k14-2', '京大', '物理', 2014, 2, { lab: '第2問', t: 'コンデンサーの過渡' }),
  mk('h10-1', '阪大', '化学', 2010, 1, { lab: '〔1〕' }),
  mk('w10-1', '東工大', '物理', 2010, 1, { an: false, sol: false }),
  mk('w10-2', '東工大', '物理', 2010, 2),
  mk('m19-1', '東大', '数学', 2019, 1),
];
const byId = new Map(items.map((x) => [x.id, x]));
const set = (over: Partial<KSet> = {}): KSet => ({
  id: 's1',
  name: 'テスト',
  full: 20,
  cond: { u: ['東大'], s: '物理', y0: 2019, y1: 2020, n: [1, 2, 3], kw: '' },
  ids: ['t19-1', 't19-2', 't19-3', 't20-1', 't20-2'],
  skip: [],
  rec: {},
  redo: [],
  createdAt: 0,
  updatedAt: 0,
  ...over,
});

describe('過去問セット：選ぶ', () => {
  it('大学は東大・京大を先に、あとは題数の多い順', () => {
    expect(univList(items)).toEqual(['東大', '京大', '東工大', '阪大']);
  });
  it('科目・年度・大問は選んだ大学にあるものだけ', () => {
    expect(subjectsFor(items, ['東大'])).toEqual(['数学', '物理']);
    expect(subjectsFor(items, ['阪大'])).toEqual(['化学']);
    expect(yearBounds(items, ['東大', '京大'], '物理')).toEqual([2014, 2020]);
    expect(yearBounds(items, ['阪大'], '物理')).toBeNull();
    expect(daiList(items, ['東大'], '物理')).toEqual([1, 2, 3]);
  });
  it('条件に合う問題（大学の並び → 新しい年度 → 大問の順）', () => {
    const c = { u: ['京大', '東大'], s: '物理', y0: 2014, y1: 2020, n: [1, 2], kw: '' };
    expect(matches(items, c).map((x) => x.id)).toEqual(['t20-1', 't20-2', 't19-1', 't19-2', 'k14-2']);
  });
  it('言葉で絞る（内容・キーワード、空白で区切るとどれも含むもの）', () => {
    const c = { u: ['京大', '東大'], s: '物理', y0: 2000, y1: 2026, n: [1, 2, 3], kw: 'コンデンサー' };
    expect(matches(items, c).map((x) => x.id)).toEqual(['t19-2', 'k14-2']);
    expect(matches(items, { ...c, kw: 'コンデンサー 誘電体' }).map((x) => x.id)).toEqual(['t19-2']);
  });
  it('名前と満点の初め（東大は20点、ほかは50点）', () => {
    // 年度は名前に入れない（取り込んだセット「東大 物理」とそろえる。本人の希望・2026-12-11）
    expect(defaultName({ u: ['東大'], s: '物理', y0: 2010, y1: 2026, n: [1], kw: '' })).toBe('東大 物理');
    expect(defaultName({ u: ['東大', '京大'], s: '物理', y0: 2019, y1: 2019, n: [1], kw: '交流' })).toBe('東大・京大 物理 交流');
    expect(yearName({ u: ['東大'], s: '物理', y0: 2010, y1: 2026, n: [1], kw: '' })).toBe('東大 物理 2010–2026');
    expect(defaultFull({ u: ['東大'], s: '物理', y0: 0, y1: 0, n: [], kw: '' })).toBe(20);
    expect(defaultFull({ u: ['東大', '京大'], s: '物理', y0: 0, y1: 0, n: [], kw: '' })).toBe(50);
  });
});

describe('過去問セット：演習記録の表', () => {
  const s = set({
    rec: {
      't19-1': [{ p: 18, d: '2026-12-01', t: 1800, m: '' }],
      't19-2': [
        { p: 6, d: '2026-12-01', t: null, m: '' },
        { p: 14, d: '2026-12-05', t: 2400, m: '' },
      ],
      't20-1': [{ p: 10, d: '2026-12-02', t: null, m: '' }],
    },
  });
  const g = gridOf(s, byId);
  it('行は新しい年度が上（本人の希望）、列は大問の番号', () => {
    expect(g.cols).toEqual([1, 2, 3]);
    expect(g.rows.map((r) => r.key)).toEqual(['東大 2020', '東大 2019']);
    expect(g.rows[0].cells.map((c) => c?.id ?? null)).toEqual(['t20-1', 't20-2', null]);
  });
  it('合計と平均は、点数を入れた大問だけ（いちばん新しい点数）', () => {
    expect(rowTotal(s, g.rows[1])).toEqual({ got: 32, max: 40 });
    expect(rowTotal(s, g.rows[0])).toEqual({ got: 10, max: 20 });
    expect(colAverages(s, g)).toEqual([14, 14, null]);
    expect(summary(s)).toEqual({ solved: 3, total: 5, ratio: 42 / 60 });
  });
  it('ほかの大学の問題を足すと、その大学の行が後ろに増える', () => {
    const g2 = gridOf(set({ ids: ['t19-1', 'k14-2'] }), byId);
    expect(g2.rows.map((r) => r.key)).toEqual(['東大 2019', '京大 2014']);
    expect(g2.cols).toEqual([1, 2]);
  });
  it('6割に届かない・「もう一度解く」の印', () => {
    expect(isWeak(s, 't19-2')).toBe(false); // 最新は14点（6割＝12点以上）
    expect(isWeak(s, 't20-1')).toBe(true); // 10点
    expect(isWeak(s, 't19-1')).toBe(false);
    expect(isWeak(set({ redo: ['t19-1'] }), 't19-1')).toBe(true);
    expect(isWeak(s, 't19-3')).toBe(false); // まだ解いていない
  });
});

describe('過去問セット：類題と新しく増えた問題', () => {
  const data: SetsData = {
    v: 1,
    updated: '',
    items,
    sim: {
      't20-1': [
        ['w10-2', 0.5],
        ['t19-1', 0.4],
        ['k14-2', 0.3],
        ['gone', 0.9],
      ],
      't19-1': [['k14-2', 0.2]],
    },
  };
  it('弱い大問にだけ。まだ解いていない問題 → 東大・京大 → 近い順（羅針盤から消えた問題は出さない）', () => {
    const s = set({
      rec: { 't20-1': [{ p: 8, d: '2026-12-02', t: null, m: '' }], 't19-1': [{ p: 20, d: '2026-12-01', t: null, m: '' }] },
    });
    const out = suggestions(s, data, byId);
    expect(out.map((g) => g.from.id)).toEqual(['t20-1']);
    expect(out[0].list.map((x) => [x.it.id, x.inSet, x.solved])).toEqual([
      ['k14-2', false, false],
      ['w10-2', false, false],
      ['t19-1', true, true],
    ]);
  });
  it('同じ条件で羅針盤に増えた問題（入れないことにしたものは除く）', () => {
    const s = set({ ids: ['t19-1', 't19-2'], skip: ['t19-3'] });
    expect(newMatches(s, items).map((x) => x.id)).toEqual(['t20-1', 't20-2']);
  });
});

describe('過去問セット：点数と時間', () => {
  it('点数は0〜満点、0.5点きざみ', () => {
    expect(validScore(0, 20)).toBe(true);
    expect(validScore(12.5, 20)).toBe(true);
    expect(validScore(20, 20)).toBe(true);
    expect(validScore(20.5, 20)).toBe(false);
    expect(validScore(-1, 20)).toBe(false);
    expect(validScore(3.3, 20)).toBe(false);
    expect(validScore(Number.NaN, 20)).toBe(false);
  });
  it('時間の書き方', () => {
    expect(fmtTime(null)).toBe('');
    expect(fmtTime(38 * 60)).toBe('38分');
    expect(fmtTime(65 * 60)).toBe('1時間5分');
    expect(fmtTime(120 * 60)).toBe('2時間');
  });
});

describe('過去問セット：設問ごとの ○×', () => {
  it('設問が見つからない問題は「全体」1つ', () => {
    expect(questionsFor(mk('a', '東大', '数学', 2019, 1))).toEqual(['全体']);
    expect(questionsFor(mk('b', '東大', '物理', 2019, 1, { q: ['I(1)', 'II'] }))).toEqual(['I(1)', 'II']);
  });
  it('○の割合で点数の目安（0.5点きざみ）。付けていなければ null', () => {
    expect(scoreFromMarks({}, 20)).toBeNull();
    expect(scoreFromMarks({ a: 'o', b: 'x', c: 'o' }, 20)).toBe(13.5);
    expect(scoreFromMarks({ a: 'o' }, 20)).toBe(20);
    expect(scoreFromMarks({ a: 'x', b: 'x' }, 50)).toBe(0);
  });
});

describe('過去問セット：汎用テンプレートと同じ表示', () => {
  it('得点率の色（5割未満はピンク、5割から緑が濃くなる）', () => {
    expect([0.49, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(shade)).toEqual(['pk', 'g0', 'g1', 'g2', 'g3', 'g4', 'g5']);
    expect(shade(0.6 - 1e-12)).toBe('g1'); // 割り算の誤差で1つ下にならない
  });
  it('上の数字：終わった割合・平均・解き直しがまだ・次の年度・まだの大問', () => {
    const s = set({
      rec: {
        't20-1': [{ p: 10, d: '2026-12-01', t: null, m: '' }],
        't20-2': [{ p: 16, d: '2026-12-02', t: null, m: '' }],
      },
      redo: ['t20-1'],
    });
    const st = statsOf(s, gridOf(s, byId));
    expect(st).toMatchObject({ done: 2, total: 5, avg: 13, redo: 1, gaps: [] });
    expect(st.pct).toBeCloseTo(0.65);
    expect(st.next).toBe(2019); // 2020 の次（2021）はないので、まだの年度でいちばん近い 2019
    const s2 = set({ rec: { 't19-1': [{ p: 10, d: '2026-12-01', t: null, m: '' }] } });
    expect(statsOf(s2, gridOf(s2, byId))).toMatchObject({ next: 2020, gaps: ['東大 2019 第2問', '東大 2019 第3問'] });
    expect(statsOf(set(), gridOf(set(), byId)).next).toBeNull();
  });
});

describe('過去問セット：あとから足す', () => {
  it('条件は大学・大問を合わせ、年度を広げる（科目・キーワードはそのまま）', () => {
    const a = { u: ['東大'], s: '物理', y0: 2010, y1: 2020, n: [1, 2], kw: '交流' };
    const b = { u: ['京大', '東大'], s: '物理', y0: 2000, y1: 2015, n: [3], kw: '' };
    expect(mergeCond(a, b)).toEqual({ u: ['東大', '京大'], s: '物理', y0: 2000, y1: 2020, n: [1, 2, 3], kw: '交流' });
  });
  it('名前は、自動で付けた名前のままなら付けかえる（自分で付けた名前は変えない）', () => {
    const a = { u: ['東大'], s: '物理', y0: 2019, y1: 2019, n: [1, 2, 3], kw: '' };
    const before = [byId.get('t19-1')!, byId.get('t19-2')!];
    const b = mergeCond(a, { ...a, y0: 2020, y1: 2020 });
    const after = [...before, byId.get('t20-1')!];
    // 年度は名前に入らないので、同じ大学の年度を足しても名前は変わらない
    expect(renamedAfterAdd('東大 物理', a, before, b, after)).toBeNull();
    const c = mergeCond(a, { ...a, u: ['京大'], y0: 2000, y1: 2020 });
    expect(renamedAfterAdd('東大 物理', a, before, c, [...before, byId.get('k14-2')!])).toBe('東大・京大 物理');
    // 前の付け方（年度入り）のままの名前も自動の名前として付けかえる
    expect(renamedAfterAdd('東大 物理 2019', a, before, b, after)).toBe('東大 物理');
    expect(renamedAfterAdd('東大 物理 2019', a, before, c, [...before, byId.get('k14-2')!])).toBe('東大・京大 物理');
    expect(renamedAfterAdd('夏の演習', a, before, b, after)).toBeNull();
  });
  it('自動の名前は年度なし。大学は実際に入っている問題から取る', () => {
    const c = { u: ['京大'], s: '物理', y0: 2000, y1: 2026, n: [1, 2, 3], kw: '' };
    expect(autoName(c, [byId.get('k14-2')!])).toBe('京大 物理');
    // 問題が1つもない大学は名前に出さない。類題で入れた条件外の問題は数えない
    const d = { u: ['東大', '京大'], s: '物理', y0: 2019, y1: 2026, n: [1, 2, 3], kw: '' };
    expect(autoName(d, [byId.get('t19-1')!, byId.get('t20-1')!, byId.get('k14-2')!])).toBe('東大 物理');
    expect(autoName(c, [])).toBe('京大 物理');
    // 前の付け方（年度入り）で付いた名前を年度なしに直す。打ち込んだ年度のままの名前も、実際の年度の名前も
    expect(fixedName('京大 物理 2000–2026', c, [byId.get('k14-2')!])).toBe('京大 物理');
    expect(fixedName('京大 物理 2014', c, [byId.get('k14-2')!])).toBe('京大 物理');
    expect(fixedName('東大・京大 物理 2019–2026', d, [byId.get('t19-1')!, byId.get('t20-1')!])).toBe('東大 物理');
    expect(fixedName('東大・京大 物理', d, [byId.get('t19-1')!, byId.get('t20-1')!])).toBe('東大 物理');
    // 自分で付けた名前・もう今の形の名前・問題を読めていないときは直さない
    expect(fixedName('京大の物理', c, [byId.get('k14-2')!])).toBeNull();
    expect(fixedName('京大 物理 2015', c, [byId.get('k14-2')!])).toBeNull();
    expect(fixedName('京大 物理', c, [byId.get('k14-2')!])).toBeNull();
    expect(fixedName('京大 物理 2000–2026', c, [])).toBeNull();
  });
});
