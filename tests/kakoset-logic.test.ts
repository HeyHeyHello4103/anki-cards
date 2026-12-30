import { describe, expect, it } from 'vitest';
import {
  colAverages,
  colLabelOf,
  daiLabel,
  daiList,
  defaultFull,
  fullOf,
  kokugoNote,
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
  nextUnmarked,
  rowTotal,
  firstRec,
  subjectsFor,
  inTable,
  ruiByYear,
  ruiDue,
  ruiGroups,
  ruiHomes,
  ruiState,
  summary,
  unsavedRuiFrom,
  tableIds,
  univList,
  validScore,
  yearBounds,
  type Item,
  type RuiRow,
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
  it('大問を選ぶボタンの文字：番号だけ。理系甲（7番から）は「甲1」、選択問題のもう一方は「4B」', () => {
    const ko = { ...items[0], id: 'kyotomath-2008a-1', u: '京大', s: '数学', y: 2008, n: 7, lab: '理系甲 第1問' };
    expect(daiLabel([...items, ko], ['京大'], '数学', 7)).toBe('甲1');
    expect(daiLabel([...items, ko], ['東大'], '物理', 1)).toBe('1');
    const b = { ...items[0], id: 'nagoyamath-2008-5', u: '名大', s: '数学', y: 2008, n: 5, lab: '第4問(B)' };
    expect(daiLabel([...items, b], ['名大'], '数学', 5)).toBe('4B');
    const k = { ...items[0], id: 'kyudaichem-2007-8', u: '九大', s: '化学', y: 2007, n: 8, lab: '〔7B〕' };
    expect(daiLabel([...items, k], ['九大'], '化学', 8)).toBe('7B');
  });
  it('表の列の見出し：番号が列と同じ書き方を先に、なければ新しい年度の書き方（選択問題の〔5B〕と前の年度の〔6〕が同じ列になる九大化学）', () => {
    const k = (y: number, n: number, lab: string) => ({ ...items[0], id: `k${y}-${n}`, u: '九大', s: '化学', y, n, lab });
    const g = (its: Item[]) => ({ cols: [6], rows: its.map((it) => ({ key: String(it.y), u: it.u, y: it.y, cells: [it] })) });
    expect(colLabelOf(g([k(2014, 6, '〔5B〕'), k(2013, 6, '〔6〕')]), 0)).toBe('〔6〕');
    expect(colLabelOf(g([k(2014, 6, '〔5B〕')]), 0)).toBe('〔5B〕');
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

describe('過去問セット：東大の国語の配点（第1問40点・第2問20点・第3問20点）', () => {
  const ja = [1, 2, 3].map((n) => mk(`todaikoku-2026-${n}`, '東大', '国語', 2026, n));
  const jaById = new Map(ja.map((x) => [x.id, x]));
  const cond = { u: ['東大'], s: '国語', y0: 2026, y1: 2026, n: [1, 2, 3], kw: '' };
  const at = (p: number) => [{ p, d: '2026-12-26', t: null, m: '' }];
  const s = (over: Partial<KSet> = {}) => set({ cond, ids: ja.map((x) => x.id), ...over });
  it('満点は40・20・20。自分で満点を変えたセットと、ほかの科目はセットの値のまま', () => {
    expect(ja.map((x) => fullOf(s(), x.id))).toEqual([40, 20, 20]);
    expect(ja.map((x) => fullOf(s({ full: 50 }), x.id))).toEqual([50, 50, 50]);
    expect(fullOf(set(), 't19-1')).toBe(20);
    expect(kokugoNote(cond, 20)).toBe(true);
    expect(kokugoNote(cond, 50)).toBe(false);
    expect(kokugoNote(set().cond, 20)).toBe(false);
  });
  it('合計・割合・6割の判定も配点どおり', () => {
    const v = s({ rec: { 'todaikoku-2026-1': at(24), 'todaikoku-2026-2': at(12), 'todaikoku-2026-3': at(20) } });
    const g = gridOf(v, jaById);
    expect(rowTotal(v, g.rows[0])).toEqual({ got: 56, max: 80 });
    expect(summary(v, jaById).ratio).toBeCloseTo(0.7);
    expect(statsOf(v, g).pct).toBeCloseTo(0.7);
    expect(isWeak(v, 'todaikoku-2026-1')).toBe(false);
    expect(isWeak(s({ rec: { 'todaikoku-2026-1': at(23) } }), 'todaikoku-2026-1')).toBe(true);
    expect(ruiState(s({ rec: { 'todaikoku-2026-1': at(20) } }), 'todaikoku-2026-1', '2026-12-26').k).toBe('later');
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
  it('初回の結果で数えると、2回解いた大問ははじめの点数（表の「初回の結果」。2026-12-17）', () => {
    expect(firstRec(s, 't19-2')?.p).toBe(6);
    expect(firstRec(s, 't19-3')).toBeNull();
    expect(rowTotal(s, g.rows[1], firstRec)).toEqual({ got: 24, max: 40 });
  });
  it('条件に入るほかの大学の問題は、その大学の行が後ろに増える', () => {
    const c = { u: ['東大', '京大'], s: '物理', y0: 2014, y1: 2020, n: [1, 2, 3], kw: '' };
    const g2 = gridOf(set({ ids: ['t19-1', 'k14-2'], cond: c }), byId);
    expect(g2.rows.map((r) => r.key)).toEqual(['東大 2019', '京大 2014']);
    expect(g2.cols).toEqual([1, 2]);
  });
  it('類題で足した問題（条件の外）は表にも合計にも入らない（本人の希望・2026-12-17）', () => {
    const s2 = set({ ids: ['t19-1', 'k14-2'], rec: { 'k14-2': [{ p: 5, d: '2026-12-01', t: null, m: '' }] } });
    const g2 = gridOf(s2, byId);
    expect(g2.rows.map((r) => r.key)).toEqual(['東大 2019']);
    expect(g2.cols).toEqual([1]);
    expect(tableIds(s2, byId)).toEqual(['t19-1']);
    expect(summary(s2, byId)).toEqual({ solved: 0, total: 1, ratio: null });
    expect(inTable(s2, byId.get('k14-2')!)).toBe(false);
    // キーワードは見ない（羅針盤の題名が変わっても表から落ちない）
    expect(inTable(set({ cond: { u: ['東大'], s: '物理', y0: 2019, y1: 2020, n: [1, 2, 3], kw: '誘電体' } }), byId.get('t19-1')!)).toBe(true);
    // 条件が読めない古いセットは全部を表に
    expect(inTable(set({ cond: { u: [], s: '', y0: 0, y1: 9999, n: [], kw: '' } }), byId.get('k14-2')!)).toBe(true);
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
  it('出すのは解いた大問（点を落とした大問から先に候補を選ぶ）。表の問題（このセットの範囲の過去問）は候補にしない', () => {
    const s = set({
      rec: {
        't20-1': [{ p: 8, d: '2026-12-02', t: null, m: '' }],
        't19-1': [{ p: 20, d: '2026-12-01', t: null, m: '' }],
      },
    });
    const out = ruiGroups(s, data, byId, '2026-12-17');
    // t19-1（満点）の候補 k14-2 は、点を落とした t20-1 が先に取るので、t19-1 には残りがない
    expect(out.map((g) => g.from?.id)).toEqual(['t20-1']);
    // t19-1 は表の問題なので出さない。東大・京大を先に選び、出すときは近い順。羅針盤から消えた問題は出さない
    expect(out[0].list.map((x) => [x.it.id, x.st.k])).toEqual([
      ['w10-2', 'todo'],
      ['k14-2', 'todo'],
    ]);
    // 満点でも、×を付けた設問があれば出す
    const s2 = set({ rec: { 't19-1': [{ p: 20, d: '2026-12-01', t: null, m: '', q: { '(1)': 'o', '(2)': 'x' } }] } });
    const g2 = ruiGroups(s2, data, byId, '2026-12-17');
    expect(g2.map((g) => [g.from?.id, g.lost])).toEqual([['t19-1', ['(2)']]]);
  });
  it('候補は each 題まで。解いた類題は元の大問が弱くなくなっても残り、1題は1つの大問の下にだけ出る', () => {
    const many: SetsData = { ...data, sim: { 't20-1': [['k14-2', 0.3], ['w10-2', 0.5], ['h10-1', 0.2]], 't19-1': [['k14-2', 0.9], ['w10-2', 0.1]] } };
    const s = set({
      rec: {
        't20-1': [{ p: 8, d: '2026-12-02', t: null, m: '' }],
        't19-1': [{ p: 6, d: '2026-12-01', t: null, m: '' }],
      },
    });
    // 表の並び（新しい年度が上）で 2020 が先。2019 には残りの候補がない
    expect(ruiGroups(s, many, byId, '2026-12-17', 2).map((g) => [g.from?.id, g.list.map((x) => x.it.id)])).toEqual([['t20-1', ['w10-2', 'k14-2']]]);
    const s2 = set({
      rec: {
        't20-1': [{ p: 20, d: '2026-12-10', t: null, m: '' }],
        'k14-2': [{ p: 12, d: '2026-12-05', t: null, m: '' }],
      },
    });
    // 満点の大問にも、まだの類題を足して3題まで出す（2026-12-22）
    expect(ruiGroups(s2, many, byId, '2026-12-17').map((g) => [g.from?.id, g.list.map((x) => x.it.id)])).toEqual([['t20-1', ['w10-2', 'k14-2', 'h10-1']]]);
  });
  it('満点の大問にも出す（本人の希望・2026-12-22）。まだの類題は点を落とした大問に先に回す。まだ解いていない大問には出さない', () => {
    const sim: SetsData = { ...data, sim: { 't20-1': [['k14-2', 0.3], ['w10-2', 0.5]], 't19-1': [['k14-2', 0.9]], 't19-2': [['h10-1', 0.4]] } };
    const s = set({
      rec: {
        't20-1': [{ p: 20, d: '2026-12-10', t: null, m: '' }],
        't19-1': [{ p: 6, d: '2026-12-10', t: null, m: '' }],
      },
    });
    // 表では 2020 が上でも、k14-2 は点を落とした 2019 第1問へ。t19-2 はまだ解いていないので出さない
    expect(ruiGroups(s, sim, byId, '2026-12-17').map((g) => [g.from?.id, g.list.map((x) => x.it.id)])).toEqual([
      ['t20-1', ['w10-2']],
      ['t19-1', ['k14-2']],
    ]);
    // 「もう一度解く」の印だけの大問（記録なし）にも出す
    expect(ruiGroups(set({ redo: ['t19-2'] }), sim, byId, '2026-12-17').map((g) => g.from?.id)).toEqual(['t19-2']);
  });
  it('どの大問の候補にもない類題（前に「セットに追加」で足した問題）は「そのほか」に', () => {
    const s = set({ ids: ['t19-1', 'w10-1'] });
    expect(ruiGroups(s, data, byId, '2026-12-17').map((g) => [g.from, g.list.map((x) => x.it.id)])).toEqual([[null, ['w10-1']]]);
  });
  describe('解いた類題は、解いたときの大問の下から動かない（2026-12-21）', () => {
    // 本人の画面で起きたこと：2016 第3問（11点・×あり）の類題として東工大を解いたら、記録のあと表の上の 2024 第3問（まだ）の下へ動き、
    // 2016 第3問の下には新しい候補が3題出た。ここでは 2020 第1問（まだ）と 2019 第3問（弱い）の近い問題に、同じ類題 w10-2 が入っている
    const sim: SetsData = {
      ...data,
      sim: {
        't20-1': [['w10-2', 0.3]],
        't19-3': [
          ['k14-2', 0.6],
          ['w10-2', 0.5],
          ['h10-1', 0.4],
          ['w10-1', 0.2],
        ],
      },
    };
    const weak = { p: 11, d: '2026-12-15', t: null, m: '', q: { 'I(4)': 'x' as const, 'II(2)': 'o' as const } };
    const solved = { p: 16.5, d: '2026-12-21', t: null, m: '' };
    const groupsOf = (s: KSet) => ruiGroups(s, sim, byId, '2026-12-21').map((g) => [g.from?.id ?? null, g.list.map((x) => x.it.id)]);
    it('覚えていない前の記録は、解いた日に弱かった大問の下に戻す（残りの候補で3題）', () => {
      const s = set({ rec: { 't19-3': [weak], 'w10-2': [solved] } });
      expect(groupsOf(s)).toEqual([['t19-3', ['k14-2', 'w10-2', 'h10-1']]]);
      expect(unsavedRuiFrom(s, sim, byId)).toEqual({ 'w10-2': 't19-3' });
    });
    it('覚えた大問（ruiFrom）があればそこ。元の大問が満点になっても動かない', () => {
      const s = set({ rec: { 't19-3': [weak, { p: 20, d: '2026-12-22', t: null, m: '' }], 'w10-2': [solved] }, ruiFrom: { 'w10-2': 't19-3' } });
      // 満点になった大問にも類題は出る（2026-12-22）ので、まだの候補も足して3題
      expect(groupsOf(s)).toEqual([['t19-3', ['k14-2', 'w10-2', 'h10-1']]]);
      expect(unsavedRuiFrom(s, sim, byId)).toEqual({});
      // 覚えた大問のほうを使う（近い問題の並びや弱さで推した大問より先）
      const s2 = set({ rec: { 't19-3': [weak], 'w10-2': [solved] }, ruiFrom: { 'w10-2': 't20-1' } });
      expect(groupsOf(s2)).toEqual([
        ['t20-1', ['w10-2']],
        ['t19-3', ['k14-2', 'h10-1', 'w10-1']],
      ]);
    });
    it('覚えた大問が表にない（外した・消えた）ときは推す。保存し直しはしない', () => {
      const s = set({ rec: { 't19-3': [weak], 'w10-2': [solved] }, ruiFrom: { 'w10-2': 'gone' } });
      expect(ruiHomes(s, sim, byId).get('w10-2')).toBe('t19-3');
      expect(unsavedRuiFrom(s, sim, byId)).toEqual({});
    });
    it('推す順：解いた日に弱かった → いま弱い → 記録のある → まだ（同じなら表の上）', () => {
      // 類題を解いた日（12-01）より前の記録がどちらにもない：いま弱い 2019 第3問を、満点の 2020 第1問より先に
      const s = set({
        rec: { 't20-1': [{ p: 20, d: '2026-12-10', t: null, m: '' }], 't19-3': [{ p: 8, d: '2026-12-10', t: null, m: '' }], 'w10-2': [{ ...solved, d: '2026-12-01' }] },
      });
      expect(ruiHomes(s, sim, byId).get('w10-2')).toBe('t19-3');
      // どちらも弱くない：記録のある大問を、まだの大問より先に
      const s2 = set({ rec: { 't19-3': [{ p: 20, d: '2026-12-10', t: null, m: '' }], 'w10-2': [solved] } });
      expect(ruiHomes(s2, sim, byId).get('w10-2')).toBe('t19-3');
      // 同じ段なら表の上（新しい年度）
      const s3 = set({ rec: { 't20-1': [{ p: 20, d: '2026-12-10', t: null, m: '' }], 't19-3': [{ p: 20, d: '2026-12-10', t: null, m: '' }], 'w10-2': [solved] } });
      expect(ruiHomes(s3, sim, byId).get('w10-2')).toBe('t20-1');
    });
  });
  it('同じ条件で羅針盤に増えた問題（入れないことにしたものは除く）', () => {
    const s = set({ ids: ['t19-1', 't19-2'], skip: ['t19-3'] });
    expect(newMatches(s, items).map((x) => x.id)).toEqual(['t20-1', 't20-2']);
  });
});

describe('過去問セット：類題の解き直しの日', () => {
  const a = (p: number, d: string) => ({ p, d, t: null, m: '' });
  const st = (rec: ReturnType<typeof a>[], redo = false) => ruiState(set({ rec: { x: rec }, redo: redo ? ['x'] : [] }), 'x', '2026-12-17');
  it('まだ・満点は済', () => {
    expect(st([]).k).toBe('todo');
    expect(st([a(20, '2026-12-01')]).k).toBe('done');
  });
  it('1回目が9割以上なら14日後に×の設問だけ、9割未満なら7日後に全体', () => {
    expect(st([a(18, '2026-12-10')])).toMatchObject({ k: 'later', next: '2026-12-24', part: '×の設問' });
    expect(st([a(12, '2026-12-10')])).toMatchObject({ k: 'due', next: '2026-12-17', part: '全体' });
    expect(st([a(12, '2026-12-11')])).toMatchObject({ k: 'later', next: '2026-12-18' });
  });
  it('2回目からは9割以上で済。印があれば済にせず7日後に全体', () => {
    expect(st([a(12, '2026-12-01'), a(18, '2026-12-08')]).k).toBe('done');
    expect(st([a(12, '2026-12-01'), a(16, '2026-12-08')])).toMatchObject({ k: 'due', next: '2026-12-15', part: '全体' });
    expect(st([a(20, '2026-12-16')], true)).toMatchObject({ k: 'later', next: '2026-12-23', part: '全体' });
    expect(st([a(10, '2026-12-10')], true)).toMatchObject({ k: 'due', next: '2026-12-17', part: '全体' });
  });
  it('解き直しの日が来た数', () => {
    const s = set({ ids: ['t19-1', 'w10-1', 'w10-2'], rec: { 'w10-1': [a(10, '2026-12-01')], 'w10-2': [a(19, '2026-12-16')] } });
    const data: SetsData = { v: 1, updated: '', items, sim: {} };
    expect(ruiDue(ruiGroups(s, data, byId, '2026-12-17'))).toBe(1);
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
  it('採点の帯は、○× を付けるとまだ付けていない次の設問へ進む（終わりまで行ったら初めに戻る。全部付けたら null）', () => {
    const qs = ['I(1)', 'I(2)', 'II'];
    expect(nextUnmarked(qs, { 'I(1)': 'o' }, 'I(1)')).toBe('I(2)');
    expect(nextUnmarked(qs, { 'I(1)': 'o', 'I(2)': 'x' }, 'I(1)')).toBe('II');
    expect(nextUnmarked(qs, { II: 'x', 'I(1)': 'o' }, 'II')).toBe('I(2)');
    expect(nextUnmarked(qs, { 'I(1)': 'o', 'I(2)': 'x', II: 'o' }, 'II')).toBeNull();
    expect(nextUnmarked(['全体'], { 全体: 'o' }, '全体')).toBeNull();
  });
});

describe('過去問セット：汎用テンプレートと同じ表示', () => {
  it('得点率の色（5割未満はピンク、5割から緑が濃くなる）', () => {
    expect([0.49, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(shade)).toEqual(['scpk', 'sc0', 'sc1', 'sc2', 'sc3', 'sc4', 'sc5']);
    expect(shade(0.6 - 1e-12)).toBe('sc1'); // 割り算の誤差で1つ下にならない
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

describe('ruiByYear（類題を年度ごとに閉じて並べる）', () => {
  const it0 = (u: string, y: number, n: number) => ({ id: `${u}${y}-${n}`, u, s: '物理', y, n, lab: `第${n}問`, t: '', an: true }) as unknown as Item;
  const row = (k: 'todo' | 'due' | 'done') =>
    ({ it: it0('京大', 2000, 1), st: k === 'todo' ? { k } : k === 'done' ? { k, last: { p: 60, d: '2026-12-01', t: null, m: '' } } : { k, last: { p: 10, d: '2026-12-01', t: null, m: '' }, next: '2026-12-08', part: '全体' } }) as RuiRow;
  it('同じ年度の大問を1つにまとめ、並びと数を保つ。大学が1つなら年度だけ', () => {
    const g = [
      { from: it0('東大', 2016, 1), lost: [], list: [row('todo'), row('due')] },
      { from: it0('東大', 2016, 3), lost: [], list: [row('done')] },
      { from: it0('東大', 2015, 2), lost: [], list: [row('todo')] },
      { from: null, lost: [], list: [row('todo')] },
    ];
    const y = ruiByYear(g);
    expect(y.map((x) => [x.label, x.groups.length, x.n, x.done, x.due])).toEqual([
      ['2016', 2, 3, 2, 1],
      ['2015', 1, 1, 0, 0],
      ['そのほか', 1, 1, 0, 0],
    ]);
  });
  it('大学が2つ以上なら見出しに大学も付ける', () => {
    const g = [
      { from: it0('東大', 2016, 1), lost: [], list: [row('todo')] },
      { from: it0('京大', 2016, 1), lost: [], list: [row('todo')] },
    ];
    expect(ruiByYear(g).map((x) => x.label)).toEqual(['東大 2016', '京大 2016']);
  });
});
