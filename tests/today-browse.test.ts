import { describe, expect, it } from 'vitest';
import type { Attempt, Item, KSet } from '../src/kakoset/logic';
import { appHref, cardRows, deckPicks, machigaiRow, kakoBrowse, kakoId, kyotsuBrowse, kyotsuCandidates, kyotsuState, matchKyotsu, readDay, readDaiStr, readKyotsuSum, yearHead, kyYearGroups, kyCatGroups, nijiCatGroups } from '../src/today/logic';

/* 「＋ 追加」を共通テスト・二次試験・その他に分けて、科目と年度から選ぶ（本人の希望・2026-12-11） */

const raw = {
  day: '2026-12-11',
  items: [
    { k: 'r:chiri', l: '共テ 地理（解き直し）', u: '問', n: 3, t: 0, c: 1, ds: [{ n: 1, m: 2, w: 0, t: 0 }] },
    { k: 'd:c24', l: '共テ 2024 本試 地理B（設問別）', u: '問', n: 30, t: 0, c: 1 },
  ],
  cat: [
    {
      s: 'chiri',
      n: '地理',
      u: '問',
      ex: [
        { k: 'd:c23', l: '共テ 2023 本試 地理B（設問別）', e: '2023 本試 地理B', y: 2023, g: 'd', n: 30, w: 2 },
        { k: 'd:c24', l: '共テ 2024 本試 地理B（設問別）', e: '2024 本試 地理B', y: 2024, g: 'd', n: 30, w: 1, d: '1:10:1:0,2:12:0:0' },
        { k: 't:c25', l: '共テ 2025 本試 地理総合，地理探究（通し）', e: '2025 本試', y: 2025, g: 't', n: 6, w: 0, d: '1:10:0:0,2:10:0:0' },
      ],
    },
    { s: 'koku', n: '国語', u: '大問', ex: [{ k: 'd:k25', l: '共テ 国語 2025 本試（大問別）', e: '2025 本試', y: 2025, g: 'd', n: 5, w: 0 }] },
  ],
};

describe('共通テストの一覧（cat）を読む', () => {
  const sum = readKyotsuSum(raw)!;
  it('items にない回は c:false で足し、ある回には科目・年度・解いたかを付ける', () => {
    expect(sum.subj).toEqual([
      { s: 'chiri', n: '地理', u: '問' },
      { s: 'koku', n: '国語', u: '大問' },
    ]);
    expect(sum.items.find((x) => x.k === 'd:c24')).toMatchObject({ c: true, s: 'chiri', g: 'd', y: 2024, w: 1 });
    expect(sum.items.find((x) => x.k === 't:c25')).toMatchObject({ c: false, u: '大問', n: 6, e: '2025 本試', ds: [{ n: 1, m: 10, w: false, t: false }, { n: 2, m: 10, w: false, t: false }] });
    expect(sum.items.find((x) => x.k === 'r:chiri')).toMatchObject({ s: 'chiri', g: 'r' });
  });
  it('候補は今まで通り c の付いたものだけ', () => {
    expect(kyotsuCandidates(sum, []).map((x) => x.k)).toEqual(['r:chiri', 'd:c24']);
  });
  it('一覧から足した回も、名前で案と合わせられ、時間に見合う大問が出る', () => {
    expect(matchKyotsu('共テ 2025 本試 地理総合，地理探究（通し）', sum)?.k).toBe('t:c25');
    const st = kyotsuState(sum, { id: 'kt:t:c25', k: 'kyotsu', key: 't:c25', label: '', u: '大問', n: 6, mins: 20 }, '2026-12-11');
    expect(st.plan).toEqual([1, 2]);
  });
  it('科目ごとに、おすすめ（解き直しが先）と、解き方ごとの回を新しい年度から', () => {
    const b = kyotsuBrowse(sum, [{ id: 'kt:d:c23', k: 'kyotsu', key: 'd:c23', label: '', u: '問', n: 30 }]);
    expect(b.map((x) => x.n)).toEqual(['地理', '国語']);
    expect(b[0].pick.map((x) => x.k)).toEqual(['r:chiri', 'd:c24']);
    expect(b[0].modes.map((m) => [m.tag, m.list.map((x) => [x.y, x.have])])).toEqual([
      ['設問別', [[2024, false], [2023, true]]],
      ['通し', [[2025, false]]],
    ]);
    expect(b[1].modes[0].tag).toBe('大問別');
  });
  it('一覧がない古いまとめでも読める', () => {
    const old = readKyotsuSum({ day: '2026-12-11', items: raw.items })!;
    expect(old.subj).toEqual([]);
    expect(kyotsuBrowse(old, [])).toEqual([]);
  });
  it('大問ごとの文を読む', () => {
    expect(readDaiStr('1:12:1:0,x,3:0:0:1')).toEqual([
      { n: 1, m: 12, w: true, t: false },
      { n: 3, m: 1, w: false, t: true },
    ]);
  });
});

const mk = (id: string, u: string, s: string, y: number, n: number): Item => ({ id, u, s, y, n, lab: `第${n}問`, t: '', an: false, sol: false, b: null });
const at = (d: string): Attempt => ({ p: 20, d, t: null, m: '' });
const items = [mk('a1', '東大', '物理', 2014, 1), mk('a2', '東大', '物理', 2014, 2), mk('b1', '東大', '物理', 2015, 1), mk('b2', '東大', '物理', 2015, 2), mk('c1', '京大', '化学', 2010, 1)];
const byId = new Map(items.map((it) => [it.id, it]));
const mkSet = (id: string, name: string, ids: string[], rec: Record<string, Attempt[]>, u: string[]): KSet => ({
  id,
  name,
  full: 20,
  cond: { u, s: '', y0: 2000, y1: 2026, n: [], kw: '' },
  ids,
  skip: [],
  rec,
  redo: [],
  createdAt: 0,
  updatedAt: 0,
});

describe('二次試験：科目と年度', () => {
  const sets = [mkSet('s1', '東大 物理 2014–2015', ['a1', 'a2', 'b1', 'b2'], { a1: [at('2026-12-01')], a2: [at('2026-12-01')], b1: [at('2026-12-05')] }, ['東大']), mkSet('s2', '京大 化学', ['c1'], {}, ['京大'])];
  it('科目ごとに、年度を新しい順に、解いた・途中・次の年度の印つきで', () => {
    const b = kakoBrowse(sets, byId, [{ id: kakoId('s1', '東大', 2014), k: 'kako', set: 's1', u: '東大', y: 2014, label: '' }]);
    expect(b.map((x) => x.subj)).toEqual(['物理', '化学']);
    expect(b[0].groups).toEqual([
      {
        set: 's1',
        u: '東大',
        title: '東大 物理',
        years: [
          { y: 2015, label: '東大 物理 2015', state: 'part', next: true, have: false },
          { y: 2014, label: '東大 物理 2014', state: 'done', next: false, have: true },
        ],
      },
    ]);
    expect(b[1].groups[0].years).toEqual([{ y: 2010, label: '京大 化学 2010', state: 'none', next: true, have: false }]);
  });
});

describe('その他：暗記カードの教材', () => {
  const DAY = 86_400_000;
  const now = 100 * DAY;
  const dayStart = now - 2 * 3600000;
  const rep = { day: '2026-12-11', at: now, decks: { d1: { n: '鉄壁', left: 3, last: now - DAY }, old: { n: '例文', left: 5, last: now - 9 * DAY }, h: { n: '構文', left: 1, last: now - 2 * DAY } } };
  it('1週間に解いていない教材も選べる。今日出ているか・外したかの印', () => {
    expect(deckPicks({ wabun: rep }, now, dayStart, ['wabun:h'], []).map((d) => [d.key, d.state])).toEqual([
      ['wabun:d1', 'on'],
      ['wabun:h', 'hidden'],
      ['wabun:old', 'off'],
    ]);
  });
  it('足した教材（show）は、1週間に解いていなくても今日の行に出る', () => {
    expect(cardRows({ wabun: rep }, now, dayStart, [], ['wabun:old']).map((r) => r.key)).toEqual(['wabun:d1', 'wabun:old', 'wabun:h']);
  });
  it('show を読む', () => {
    expect(readDay({ items: [], show: ['wabun:old', 'wabun:old', 3] }).show).toEqual(['wabun:old']);
    expect(readDay({ items: [] }).show).toEqual([]);
  });
});

describe('yearHead', () => {
  it('年度と本試・追試を大きい字、科目名を小さい字に分ける', () => {
    expect(yearHead('2019 本試 地理B')).toEqual(['2019 本試', '地理B']);
    expect(yearHead('2026 追試 地理総合，地理探究')).toEqual(['2026 追試', '地理総合，地理探究']);
    expect(yearHead('2021')).toEqual(['2021', '']);
  });
});

describe('その他：勉強ホームの教材を全部（本人の希望・2026-12-11）', () => {
  const now = Date.parse('2026-12-11T10:00:00Z');
  const dayStart = Date.parse('2026-12-10T19:00:00Z');
  const rep = { day: '2026-12-11', at: now, decks: { tep: { n: '鉄壁 英和', left: 0, last: now - 1000 }, tepj: { n: '鉄壁 和英', left: 44, last: now - 500 }, never: { n: '構文', left: 10, last: 0 } } };
  it('まだ解いていない教材（last 0）は、その他には並ぶが今日の行には出ない', () => {
    expect(deckPicks({ wabun: rep }, now, dayStart, [], []).map((d) => [d.key, d.state, d.group])).toEqual([
      ['wabun:tepj', 'on', '英語系暗記カード'],
      ['wabun:tep', 'on', '英語系暗記カード'],
      ['wabun:never', 'off', '英語系暗記カード'],
    ]);
    expect(cardRows({ wabun: rep }, now, dayStart, []).map((r) => r.label)).toEqual(['和文英訳 鉄壁 英和', '和文英訳 鉄壁 和英']);
  });
  it('まちがいカードは、1週間使っていなくても show にあれば出る', () => {
    const cards = { a: { s: { due: 0, lr: now - 30 * 86_400_000 } } };
    expect(machigaiRow(cards, now, [])).toBeNull();
    expect(machigaiRow(cards, now, [], ['machigai'])?.left).toBe(1);
  });
  it('東大リスニングは、ページのキーつきの手で済みにする項目', () => {
    const d = readDay({ items: [{ id: 'f1', k: 'free', t: '東大リスニング', done: false, a: 'listen' }, { id: 'f2', k: 'free', t: 'x', done: false, a: 'nope' }] });
    expect(d.items).toEqual([
      { id: 'f1', k: 'free', t: '東大リスニング', done: false, a: 'listen' },
      { id: 'f2', k: 'free', t: 'x', done: false },
    ]);
    expect(appHref('listen')).toBe('./listen/');
    expect(appHref(undefined)).toBeUndefined();
  });
});

describe('kyYearGroups', () => {
  const mk = (e: string) => ({ l: e, e });
  it('本試・追試・その他の順にまとめ、年度だけにする', () => {
    const g = kyYearGroups([mk('2026 追試 地理総合，地理探究'), mk('2026 本試 地理総合，地理探究'), mk('2025 試作問題'), mk('2025 追試'), mk('2025 本試'), mk('2024 本試 地理B')]);
    expect(g.map((x) => x.tag)).toEqual(['本試', '追試', '試作問題']);
    expect(g[0].cells.map((c) => [c.year, c.sub])).toEqual([
      ['2026', ''],
      ['2025', ''],
      ['2024', ''],
    ]);
    expect(g[1].cells.map((c) => c.year)).toEqual(['2026', '2025']);
  });
  it('同じまとまりに同じ年度が2つあるときだけ科目名を残す', () => {
    const g = kyYearGroups([mk('2014 本試 数学Ⅰ・数学A'), mk('2014 本試 数学Ⅰ'), mk('2013 本試 数学Ⅰ・数学A')]);
    expect(g[0].cells.map((c) => c.sub)).toEqual(['数学Ⅰ・数学A', '数学Ⅰ', '']);
  });
  it('形が違う名前はその他に名前ごと', () => {
    const g = kyYearGroups([mk('サンプル'), mk('2020 本試 国語')]);
    expect(g.map((x) => x.tag)).toEqual(['本試', 'その他']);
    expect(g[1].cells[0].year).toBe('サンプル');
  });
});

describe('kyCatGroups（「＋ 追加」の共テの科目を教科にまとめる）', () => {
  it('演習ページの上の段と同じ並び・名前。科目のない教科は出さず、知らない科目は後ろに', () => {
    const B = [{ s: 'math2', n: '数学ⅡBC' }, { s: 'koku', n: '国語' }, { s: 'zzz', n: '何か' }, { s: 'math1', n: '数学ⅠA' }, { s: 'eigo', n: '英語リーディング' }];
    expect(kyCatGroups(B)).toEqual([
      { c: 'koku', n: '国語', subs: [{ s: 'koku', n: '国語' }] },
      { c: 'eng', n: '英語', subs: [{ s: 'eigo', n: 'リーディング' }] },
      { c: 'math', n: '数学', subs: [{ s: 'math1', n: '数学ⅠA' }, { s: 'math2', n: '数学ⅡBC' }] },
      { c: 'x:zzz', n: '何か', subs: [{ s: 'zzz', n: '何か' }] },
    ]);
    expect(kyCatGroups([])).toEqual([]);
  });
});

describe('nijiCatGroups（「＋ 追加」の二次の科目を教科にまとめる）', () => {
  it('理科は物理・化学を2段目に、数学は1つだけ。知らない科目は後ろに', () => {
    const B = [{ subj: '化学' }, { subj: '数学' }, { subj: '物理' }, { subj: '小論文' }];
    expect(nijiCatGroups(B)).toEqual([
      { c: 'math', n: '数学', subs: [{ s: '数学', n: '数学' }] },
      { c: 'sci', n: '理科', subs: [{ s: '物理', n: '物理' }, { s: '化学', n: '化学' }] },
      { c: 'x:小論文', n: '小論文', subs: [{ s: '小論文', n: '小論文' }] },
    ]);
  });
});
