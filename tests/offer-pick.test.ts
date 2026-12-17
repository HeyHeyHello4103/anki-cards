import { describe, expect, it } from 'vitest';
// @ts-expect-error 型のない .mjs（tools/claude-offer/core.mjs）
import * as core from '../tools/claude-offer/core.mjs';
import {
  NO_PICK,
  kakoCandidates,
  kakoCells,
  kakoPickNames,
  kakoYearOk,
  nijiTable,
  pickInRange,
  readYears,
  GOAL_HEAD,
  setYears,
  yearOf,
  pickOn,
  setBases,
  setPick,
  usedPickKeys,
  pickAllows,
  pickChoices,
  pickKeyOf,
  pickKeys,
  readKyotsuSum,
  readPick,
  sameKey,
  togglePick,
} from '../src/today/logic';
import type { Item, KSet } from '../src/kakoset/logic';

// Claudeの案に入れてよいもの（本人の希望・2026-12-15「一回触っちゃったらいらんやつもやってしまうことになるから、
// 案として入れてもいいよって内容をあらかじめ選択しておく」）。勉強ホーム（src/today/logic.ts）と毎朝の案作り（tools/claude-offer/core.mjs）で同じキーになること

/** 共通テスト側のまとめ（kakomon_home/sum）の例 */
const KSUM = {
  day: '2026-12-15',
  items: [
    { k: 'r:phys', l: '共テ 物理（解き直し）', u: '問', n: 3, t: 0, c: 1 },
    { k: 'd:p2020h', l: '共テ 物理 2020 本試（設問別）', u: '問', n: 20, t: 0, c: 1 },
    { k: 't:k2024t', l: '共テ 2024 追試 国語（通し）', u: '大問', n: 5, t: 0, c: 1 },
  ],
  cat: [
    {
      s: 'phys',
      n: '物理',
      u: '問',
      ex: [
        { k: 'd:p2020h', l: '共テ 物理 2020 本試（設問別）', e: '2020 本試', y: 2020, g: 'd', n: 20, w: 1 },
        { k: 'd:p2021h', l: '共テ 物理 2021 本試（設問別）', e: '2021 本試', y: 2021, g: 'd', n: 20, w: 0 },
        { k: 't:p2021h', l: '共テ 物理 2021 本試（通し）', e: '2021 本試', y: 2021, g: 't', n: 4, w: 0 },
        { k: 'd:p2025s', l: '共テ 物理 2025 試作問題（設問別）', e: '2025 試作問題', y: 2025, g: 'd', n: 20, w: 0 },
      ],
    },
    {
      s: 'koku',
      n: '国語',
      u: '大問',
      ex: [
        { k: 'd:k2024t', l: '共テ 2024 追試 国語（大問別）', e: '2024 追試 国語', y: 2024, g: 'd', n: 5, w: 2 },
        { k: 't:k2024t', l: '共テ 2024 追試 国語（通し）', e: '2024 追試 国語', y: 2024, g: 't', n: 5, w: 1 },
      ],
    },
    { s: 'bio', n: '生物', u: '問', ex: [{ k: 'd:b2020', l: '共テ 生物 2020 本試（設問別）', e: '2020 本試', y: 2020, g: 'd', n: 20, w: 0 }] },
  ],
};
const DECKS = ['和文英訳 鉄壁 英和', '和文英訳 鉄壁 英和 多義語', '古文単語330 日本語訳', '精選漢文 句形'];
const BASES = ['東大 物理', '旧帝大 化学'];
const client = pickKeys({ decks: DECKS, bases: BASES, sum: readKyotsuSum(KSUM) });
const server = core.pickKeys({ decks: DECKS, bases: BASES, ksum: KSUM });

describe('案の文 → 教材のキー（勉強ホームと毎朝の案作りで同じ）', () => {
  const cases: [string, string | null][] = [
    ['和文英訳 鉄壁 英和', '和文英訳 鉄壁 英和'],
    ['和文英訳 鉄壁 英和 多義語', '和文英訳 鉄壁 英和 多義語'],
    ['和文英訳 鉄壁 英和 多義語を50語', '和文英訳 鉄壁 英和 多義語'],
    ['鉄壁の英和を50語（名前どおりでない文は教材でない項目）', null],
    ['まちがいカード', 'まちがいカード'],
    ['まちがいカードの復習', 'まちがいカード'],
    ['東大 物理 2015', '東大 物理'],
    ['旧帝大 化学 京大 2019', '旧帝大 化学 京大'],
    ['東大物理の2015の見直し', '東大 物理'],
    ['共テ 物理 2020 本試（設問別）', '共テ 物理（設問別）'],
    ['共テ 物理 2025 試作問題（設問別）', '共テ 物理（設問別）'],
    ['共テ 物理（解き直し）', '共テ 物理（解き直し）'],
    ['共テ 2024 追試 国語（通し）', '共テ 国語（通し）'],
    ['共テ 2024 追試 国語（大問別）', '共テ 国語（大問別）'],
    ['共テ 化学 2022 本試（設問別）', '共テ 化学（設問別）'],
    ['英語の授業の予習', null],
    ['数学 青チャート 例題10題', null],
  ];
  it.each(cases)('%s → %s', (t, want) => {
    expect(pickKeyOf(t, client)).toBe(want);
    expect(core.materialKey(t, server)).toBe(want);
  });
  it('同じ教材とみなす名前の落とし方は同じ', () => {
    for (const t of ['東大 物理 2015', '共テ 物理 2020 本試（設問別）', '共テ 2024 追試 国語（大問別）', '和文英訳 鉄壁 英和']) expect(sameKey(t)).toBe(core.offerKey(t));
  });
});

describe('入れてよいか', () => {
  const pick = { allow: ['共テ 物理（設問別）', '東大 物理', '旧帝大 化学 京大', '和文英訳 鉄壁 英和'], free: true, texts: [], yr: [] };
  const sp = core.readPick(pick);
  it('一度も選んでいなければ全部（今までどおり）', () => {
    expect(readPick({ code: 'x' })).toEqual(NO_PICK);
    expect(core.readPick({ code: 'x', texts: [] })).toBeNull();
    expect(core.readPick({ code: 'x', auto: true })).toBeNull();
    expect(pickAllows(NO_PICK, '共テ 生物（設問別）')).toBe(true);
    expect(core.pickAllows(null, '共テ 生物（設問別）')).toBe(true);
  });
  it('選んだものだけ。選んだあとに使い始めた教材は入れない', () => {
    for (const [k, want] of [
      ['共テ 物理（設問別）', true],
      ['共テ 物理（通し）', false],
      ['共テ 生物（設問別）', false],
      ['東大 物理', true],
      ['和文英訳 鉄壁 英和', true],
      ['和文英訳 鉄壁 英和 多義語', false],
      [null, true],
    ] as const) {
      expect(pickAllows(readPick(pick), k, BASES)).toBe(want);
      expect(core.pickAllows(sp, k, BASES)).toBe(want);
    }
  });
  it('大学が複数のセットの名前だけのときは、どれかの大学を入れていればよい（ほかの教材の名前は前方一致にしない）', () => {
    expect(core.pickAllows(sp, '旧帝大 化学', BASES)).toBe(true);
    expect(core.pickAllows(core.readPick({ allow: ['和文英訳 鉄壁 英和 多義語'] }), '和文英訳 鉄壁 英和', BASES)).toBe(false);
  });
  it('教材でない項目は free が false のときだけ入れない', () => {
    expect(pickAllows({ allow: null, free: false, texts: [], yr: [] }, null)).toBe(false);
    expect(pickAllows({ allow: null, free: false, texts: [], yr: [] }, '共テ 生物（設問別）')).toBe(true);
    expect(core.pickAllows(core.readPick({ free: false }), null)).toBe(false);
  });
});

describe('並べるもの・切り替え（2026-12-16〜 まだ使っていない教材も並べる）', () => {
  const c = pickChoices({
    sum: readKyotsuSum(KSUM),
    decks: [
      { group: '英語 復習カード', label: '和文英訳 鉄壁 英和', used: true },
      { group: '英語 復習カード', label: '和文英訳 鉄壁 和英', used: false },
      { group: '古文・漢文 復習カード', label: '精選漢文 句形', used: true },
    ],
    machigai: { used: true },
    niji: [
      { name: '東大 物理', u: '東大', s: '物理', used: true, years: [2010, 2011] },
      { name: '京大 化学', u: '京大', s: '化学', used: false, years: [2015] },
      { name: '東大 物理 力学', u: '東大', s: '物理', used: false, years: [2001, 2010] },
    ],
  });
  it('共テは科目すべて（まだ解いていない科目も）。解き方ごと（設問別か大問別・通し・解き直し）', () => {
    expect(c.ky.map((s) => [s.n, s.used, s.cells.map((x) => x.label)])).toEqual([
      ['物理', true, ['設問別', '通し', '解き直し']],
      ['国語', true, ['大問別', '通し', '解き直し']],
      ['生物', false, ['設問別', '解き直し']],
    ]);
    expect(c.cards.map((g) => g.group)).toEqual(['英語 復習カード', '古文・漢文 復習カード', 'そのほかの教材']);
    expect(c.cards[2].items.map((x) => x.key)).toEqual(['まちがいカード', '東大リスニング']);
  });
  it('一度も選んでいないうちは、使ったことのあるものと登録した教材だけ ✓', () => {
    const used = usedPickKeys(c, [{ n: '青チャート 数学IA', m: '' }]);
    expect(pickOn(NO_PICK, used, '共テ 物理（通し）')).toBe(true);
    expect(pickOn(NO_PICK, used, '共テ 生物（設問別）')).toBe(false);
    expect(pickOn(NO_PICK, used, '和文英訳 鉄壁 和英')).toBe(false);
    expect(pickOn(NO_PICK, used, '京大 化学')).toBe(false);
    expect(pickOn(NO_PICK, used, '青チャート 数学IA')).toBe(true);
  });
  it('初めて切り替えるときは、使ったことのあるもの全部から始める。科目の追加はその科目の解き方をまとめて入れる', () => {
    const used = usedPickKeys(c);
    const a = togglePick(NO_PICK, used, '共テ 物理（通し）');
    expect(a).not.toContain('共テ 物理（通し）');
    expect(a).toHaveLength(used.length - 1);
    const b = setPick({ ...NO_PICK, allow: a }, used, ['共テ 生物（設問別）', '共テ 生物（解き直し）'], true);
    expect(b.slice(-2)).toEqual(['共テ 生物（設問別）', '共テ 生物（解き直し）']);
    expect(setPick({ ...NO_PICK, allow: b }, used, ['共テ 生物（設問別）', '共テ 生物（解き直し）'], false)).toEqual(a);
    expect(togglePick({ allow: ['昔の教材'], free: true, texts: [], yr: [] }, used, '京大 化学')).toEqual(['昔の教材', '京大 化学']);
  });
  it('過去問セットの名前は全部のセット（解いていないものも）', () => {
    const set = (name: string, rec: Record<string, unknown[]>) => ({ id: name, name, rec }) as unknown as KSet;
    expect(setBases([set('東大 物理 1999–2026', { a: [{ d: '2026-12-01' }] }), set('京大 化学 2000–2026', {})])).toEqual(['東大 物理', '京大 化学']);
  });
  it('登録した教材は、名前・メモの長さと数をそろえて読む', () => {
    const p = readPick({ texts: [{ n: '  青チャート   数学IA ', m: ' 例題を1日10題 ' }, { n: '青チャート 数学IA', m: '重複' }, { n: '', m: 'x' }, 5] });
    expect(p.texts).toEqual([{ n: '青チャート 数学IA', m: '例題を1日10題' }]);
    expect(core.readTexts([{ n: '  青チャート   数学IA ', m: ' 例題を1日10題 ' }])).toEqual(p.texts);
  });
});

describe('毎朝の案作り：選んでいない教材を要約・頼み方・答えから外す', () => {
  const pick = core.readPick({ allow: ['共テ 物理（設問別）', '東大 物理', '和文英訳 鉄壁 英和'], free: false });
  const m = {
    decks: [
      { label: '和文英訳 鉄壁 英和', last: 2, lastDay: '2026-12-14', left: 10 },
      { label: '古文単語330 日本語訳', last: 1, lastDay: '2026-12-13', left: null },
    ],
    never: [],
    machigai: { lastDay: '2026-12-14', left: 3 },
    ky: [
      { n: '物理', done: 1, part: 1, total: 8 },
      { n: '国語', done: 1, part: 0, total: 5 },
    ],
    kyCands: ['共テ 物理（解き直し）', '共テ 物理 2020 本試（設問別）', '共テ 2024 追試 国語（通し）'],
    kyRec: { q: 40, dai: 5 },
    sets: [
      { base: '東大 物理', n: 4, last: '2026-12-10' },
      { base: '旧帝大 化学', n: 2, last: '2026-12-01' },
    ],
  };
  it('使ったことのある教材は選んだものだけ', () => {
    const f = core.pickMaterials(m, pick, server);
    expect(f.decks.map((d: { label: string }) => d.label)).toEqual(['和文英訳 鉄壁 英和']);
    expect(f.machigai).toBeNull();
    expect(f.ky.map((k: { n: string }) => k.n)).toEqual(['物理']);
    expect(f.kyCands).toEqual(['共テ 物理 2020 本試（設問別）']);
    expect(f.sets.map((s: { base: string }) => s.base)).toEqual(['東大 物理']);
    const facts = core.factsText({ days: 3, q: 40, dai: 0 }, f);
    expect(facts).not.toContain('古文単語330');
    expect(facts).not.toContain('国語');
    expect(core.pickMaterials(m, null, server)).toBe(m);
  });
  it('要約の候補・暗記カード・過去問セットの行から外す（今日やることの行は残す）', () => {
    const text = [
      '# 勉強ホームの今日やること（学習日 2026-12-15、朝4時区切り）',
      '',
      '- [ ] 古文単語330 日本語訳（残り 5枚）',
      '',
      '## 「＋ 追加」に出ている候補（…）',
      '- 東大 物理 2016',
      '- 旧帝大 化学 京大 2019',
      '- 共テ 物理 2020 本試（設問別）',
      '- 共テ 2024 追試 国語（通し）',
      '',
      '## 過去問セットの進み具合（…）',
      '- 東大 物理：解いた年度 2015（1/20年度）',
      '- 旧帝大 化学 京大：解いた年度 なし（0/20年度）、途中 2019',
      '',
      '## 使ったことのある暗記カード（…）',
      '- 和文英訳 鉄壁 英和（最後に解いた日 2026-12-14）',
      '- 古文単語330 日本語訳（最後に解いた日 2026-12-13）',
      '- まちがいカード（最後に解いた日 2026-12-14、今日の残り 3枚）',
    ].join('\n');
    const out = core.dropDenied(text, pick, server);
    expect(out).toContain('- [ ] 古文単語330 日本語訳（残り 5枚）');
    expect(out).toContain('- 東大 物理 2016');
    expect(out).toContain('- 共テ 物理 2020 本試（設問別）');
    expect(out).toContain('- 東大 物理：解いた年度');
    expect(out).toContain('- 和文英訳 鉄壁 英和（最後に解いた日');
    for (const gone of ['旧帝大 化学 京大 2019', '国語（通し）', '- 旧帝大 化学 京大：', '- 古文単語330 日本語訳（最後に', '- まちがいカード（']) expect(out).not.toContain(gone);
    expect(core.dropDenied(text, null, server)).toBe(text);
  });
  it('答えからも外し、頼み方に選んだことを書く', () => {
    const deny = (t: string) => !core.pickAllows(pick, core.materialKey(t, server), server.bases);
    const raw = {
      items: [
        { text: '和文英訳 鉄壁 英和', minutes: 30 },
        { text: '古文単語330 日本語訳', minutes: 20 },
        { text: '東大 物理 2016', minutes: 120 },
        { text: '英語の授業の予習', minutes: 30 },
      ],
    };
    expect(core.cleanOffer(raw, '2026-12-15', 480, [], [], deny).items).toEqual(['和文英訳 鉄壁 英和', '東大 物理 2016']);
    expect(core.cleanOffer(raw, '2026-12-15', 480).items).toHaveLength(4);
    const t = core.pickText(pick);
    expect(t).toContain('共通テストで入れてよい科目と解き方：物理（設問別）');
    expect(t).toContain('教材でない項目（長期の目標から考えた項目・自由な文の項目）は入れない');
    expect(core.pickText(core.readPick({ allow: [] }))).toContain('kyotsu は空にする');
    expect(core.pickText(null)).toBe('');
  });
  it('共テ専用の案も、選んだ科目と解き方の候補だけ', () => {
    const f = core.pickMaterials(m, pick, server);
    const ky = core.cleanKy({ kyotsu: [{ text: '共テ 2024 追試 国語（通し）', minutes: 80 }, { text: '共テ 物理 2020 本試（設問別）', minutes: 60 }] }, '2026-12-15', f.kyCands);
    expect(ky.items).toEqual(['共テ 物理 2020 本試（設問別）']);
  });
});

describe('「入れてよいもの」で出さなかった案は×に数えない', () => {
  it('no のある日は答えた案（took・no）だけ数える。no のない古い形の決めた日は今までどおり全部', () => {
    const days = [
      { day: '2026-12-14', off: { sig: '2026-12-14\n和文英訳 鉄壁 英和\n古文単語330 日本語訳\n東大 物理 2016', took: ['和文英訳 鉄壁 英和'], no: ['東大 物理 2016'], skip: false, fix: true } },
      { day: '2026-12-13', off: { sig: '2026-12-13\n古文単語330 日本語訳', took: [], skip: true, fix: true } },
    ];
    const st = core.replyStats(days, '2026-12-15');
    expect(st.get('古文単語330 日本語訳')).toMatchObject({ offered: 1, took: 0, streak: 1, last: '2026-12-13' });
    expect(st.get('東大 物理')).toMatchObject({ offered: 1, took: 0, streak: 1 });
    expect(st.get('和文英訳 鉄壁 英和')).toMatchObject({ offered: 1, took: 1 });
  });
});

describe('暗記カードの行の名前（精選漢文は頭に古文単語330を付けない。勉強ホームと同じ）', () => {
  it('deckLabel', () => {
    expect(core.deckLabel('古文単語330', '精選漢文 句形', ['精選漢文'])).toBe('精選漢文 句形');
    expect(core.deckLabel('古文単語330', '日本語訳', ['精選漢文'])).toBe('古文単語330 日本語訳');
    const u = core.usedMaterials({ reports: { kobun330: { day: '2026-12-15', at: 0, decks: { a: { n: '精選漢文 句形', left: 1, last: 5 } } } } }, '2026-12-15', 10);
    expect(u.decks[0].label).toBe('精選漢文 句形');
  });
});

describe('まだ使っていない教材も、選べば案に入る（2026-12-16「今使ってない教材も入れていいよ」）', () => {
  const pick = core.readPick({
    allow: ['共テ 物理（設問別）', '共テ 生物（設問別）', '共テ 国語（通し）', '和文英訳 鉄壁 和英', '京大 化学', '青チャート 数学IA'],
    texts: [
      { n: '青チャート 数学IA', m: '例題を1日10題。今は2章' },
      { n: '重要問題集 化学', m: '' },
    ],
  });
  const km = core.pickKeys({ decks: ['和文英訳 鉄壁 英和', '和文英訳 鉄壁 和英'], bases: ['東大 物理', '京大 化学'], ksum: KSUM, texts: pick.texts.map((t: { n: string }) => t.n) });
  const used0 = {
    decks: [{ label: '和文英訳 鉄壁 英和', last: 2, lastDay: '2026-12-14', left: 10 }],
    never: ['和文英訳 鉄壁 和英'],
    machigai: null,
    ky: [
      { n: '物理', done: 1, part: 1, total: 4 },
      { n: '国語', done: 1, part: 1, total: 2 },
    ],
    kyCands: ['共テ 物理（解き直し）', '共テ 物理 2020 本試（設問別）', '共テ 2024 追試 国語（通し）'],
    kyRec: null,
    sets: [{ base: '東大 物理', n: 4, last: '2026-12-10' }],
  };
  const m = core.pickMaterials(used0, pick, km, { never: used0.never, allBases: ['東大 物理', '京大 化学'], ksum: KSUM });
  it('選んだ、まだ使っていない暗記カード・過去問セット・共テの科目を足す（選んでいない使った教材は外す）', () => {
    expect(m.decks.map((d: { label: string; fresh?: boolean }) => [d.label, !!d.fresh])).toEqual([['和文英訳 鉄壁 和英', true]]);
    expect(m.sets.map((x: { base: string; fresh?: boolean }) => [x.base, !!x.fresh])).toEqual([['京大 化学', true]]);
    expect(m.ky.map((k: { n: string; fresh?: boolean }) => [k.n, !!k.fresh])).toEqual([
      ['物理', false],
      ['国語', false],
      ['生物', true],
    ]);
    const facts = core.factsText({ days: 0, q: 0, dai: 0 }, m);
    expect(facts).toContain('- 暗記カード：和文英訳 鉄壁 和英（まだ使っていない。本人が入れてよいと選んだ）');
    expect(facts).toContain('- 過去問セット：京大 化学（まだ使っていない。本人が入れてよいと選んだ）');
    expect(facts).toContain('- 共通テスト過去問：生物（まだ使っていない。本人が入れてよいと選んだ）');
    expect(facts).toContain('- 本人が登録した教材：青チャート 数学IA（メモ：例題を1日10題。今は2章）');
    expect(facts).not.toContain('重要問題集');
    expect(facts).not.toContain('和文英訳 鉄壁 英和（');
  });
  it('候補のない科目と解き方は、まだ解いていない本試のいちばん古い回から始める', () => {
    expect(core.starterKy(KSUM, pick)).toEqual([{ k: 'd:b2020', l: '共テ 生物 2020 本試（設問別）', u: '問', n: 20 }]);
    expect(m.kyCands).toEqual(['共テ 物理 2020 本試（設問別）', '共テ 2024 追試 国語（通し）', '共テ 生物 2020 本試（設問別）']);
    const ky = core.cleanKy({ kyotsu: [{ text: '共テ 生物 2020 本試（設問別）', minutes: 40 }] }, '2026-12-15', m.kyCands);
    expect(ky.items).toEqual(['共テ 生物 2020 本試（設問別）']);
    expect(core.kyIts(ky.items, [...KSUM.items, ...m.kyStart])).toEqual([{ k: 'd:b2020', u: '問', n: 20 }]);
  });
  it('登録した教材の名前が入った文はその教材。選んでいない登録した教材は落とす', () => {
    expect(core.materialKey('青チャート 数学IA 例題51〜60', km)).toBe('青チャート 数学IA');
    expect(pickKeyOf('青チャート 数学IA 例題51〜60', pickKeys({ decks: [], bases: [], sum: null, texts: ['青チャート 数学IA'] }))).toBe('青チャート 数学IA');
    expect(core.materialKey('東大リスニング 1回分', km)).toBe('東大リスニング');
    const deny = (t: string) => !core.pickAllows(pick, core.materialKey(t, km), km.bases);
    const r = core.cleanOffer({ items: [{ text: '青チャート 数学IA 例題51〜60', minutes: 60 }, { text: '重要問題集 化学 1〜10', minutes: 60 }, { text: '和文英訳 鉄壁 和英', minutes: 20 }] }, '2026-12-15', 480, [], [], deny);
    expect(r.items).toEqual(['青チャート 数学IA 例題51〜60', '和文英訳 鉄壁 和英']);
    expect(core.pickText(pick)).toContain('名前を文の頭にそのまま書き');
  });
  it('一度も選んでいなくても、登録した教材は入れてよい', () => {
    const p = core.readPick({ texts: [{ n: '青チャート 数学IA', m: 'メモ' }] });
    expect(p.allow).toBeNull();
    expect(core.pickTexts(p)).toEqual([{ n: '青チャート 数学IA', m: 'メモ' }]);
    expect(core.pickMaterials(used0, p, km).texts).toHaveLength(1);
    expect(core.hasMaterial('', { decks: [], machigai: null, ky: [], kyRec: null, sets: [], texts: [{ n: 'x', m: '' }] })).toBe(true);
  });
});

describe('年度の範囲（2026-12-16「範囲指定もできるようにしたい年度だとか」）', () => {
  // 過去問セット：東大 物理（東大だけ）と、東大・京大 化学（大学が2つ）
  const item = (id: string, u: string, sub: string, y: number): Item => ({ id, u, s: sub, y, n: 1, lab: '第1問', t: '', an: false, sol: false, b: null }) as unknown as Item;
  const items = [item('a1', '東大', '物理', 2000), item('a2', '東大', '物理', 2010), item('a3', '東大', '物理', 2020), item('b1', '東大', '化学', 2015), item('b2', '京大', '化学', 2016)];
  const byId = new Map(items.map((it) => [it.id, it]));
  const ks = (id: string, name: string, u: string[], sub: string, ids: string[], rec: Record<string, unknown[]> = {}) =>
    ({ id, name, cond: { u, s: sub, y0: 2000, y1: 2020, n: [], kw: '' }, ids, skip: [], rec, redo: [] }) as unknown as KSet;
  const sets = [ks('s1', '東大 物理', ['東大'], '物理', ['a1', 'a2', 'a3'], { a1: [{ d: '2026-12-01' }] }), ks('s2', '化学セット', ['東大', '京大'], '化学', ['b1', 'b2'])];
  const names = kakoPickNames(sets, byId);
  const cCells = kakoCells(names);
  const sCells = core.kakoCells(sets);
  const raw = { allow: null, yr: [{ k: '共テ 物理', a: 2021, b: 2025 }, { k: '東大 物理', a: 2005, b: 2015 }, { k: ' 京大  化学 ', a: 2016, b: 2016 }, { k: 'x', a: 2020, b: 2010 }, { k: 'y', a: 1800, b: 2000 }] };
  const cp = readPick(raw);
  const sp = core.readPick(raw);
  const ckm = pickKeys({ decks: [], bases: setBases(sets), sum: readKyotsuSum(KSUM), cells: cCells });
  const skm = core.pickKeys({ decks: [], bases: sets.map((x) => x.name), ksum: KSUM, cells: sCells });
  it('読み方は同じ（逆さ・おかしな年度は捨てる）', () => {
    expect(cp.yr).toEqual([
      { k: '共テ 物理', a: 2021, b: 2025 },
      { k: '東大 物理', a: 2005, b: 2015 },
      { k: '京大 化学', a: 2016, b: 2016 },
    ]);
    expect(sp.yr).toEqual(cp.yr);
    expect(readYears('x')).toEqual([]);
    expect(core.readPick({ yr: [{ k: '共テ 物理', a: 2021, b: 2025 }] })).not.toBeNull();
  });
  it('過去問セットの名前 → 大学と科目は同じ', () => {
    expect([...cCells]).toEqual([
      ['東大 物理', ['東大 物理']],
      ['化学セット 東大', ['東大 化学']],
      ['化学セット 京大', ['京大 化学']],
    ]);
    expect([...sCells]).toEqual([...cCells]);
  });
  it('案の文の年度が範囲に入っているか（勉強ホームと毎朝の案作りで同じ）', () => {
    const cases: [string, boolean][] = [
      ['共テ 物理 2020 本試（設問別）', false],
      ['共テ 物理 2021 本試（通し）', true],
      ['共テ 物理（解き直し）', true],
      ['共テ 2024 追試 国語（通し）', true],
      ['東大 物理 2000', false],
      ['東大 物理 2010', true],
      ['化学セット 京大 2015', false],
      ['化学セット 京大 2016', true],
      ['化学セット 東大 2015', true],
      ['英語の授業の予習 2020', true],
    ];
    for (const [t, want] of cases) {
      expect([t, pickInRange(cp, pickKeyOf(t, ckm), t, ckm)]).toEqual([t, want]);
      expect([t, core.pickInRange(sp, core.materialKey(t, skm), t, skm)]).toEqual([t, want]);
    }
    expect(yearOf('東大 物理 2015 第1問')).toBe(2015);
    expect(yearOf('第12問')).toBeNull();
    expect(core.yearOf('共テ 2024 追試 国語（通し）')).toBe(2024);
  });
  it('表：大学×科目のますに、そのセットの名前と年度をまとめる', () => {
    const c = pickChoices({ sum: null, decks: [], machigai: null, niji: names });
    expect(c.niji.map((x) => [x.u, x.s, x.items.map((i) => i.key), x.years])).toEqual([
      ['東大', '物理', ['東大 物理'], [2000, 2010, 2020]],
      ['東大', '化学', ['化学セット 東大'], [2015]],
      ['京大', '化学', ['化学セット 京大'], [2016]],
    ]);
    expect(nijiTable(c.niji)).toEqual({ univs: ['東大', '京大'], subjs: ['物理', '化学'] });
    expect(usedPickKeys(c)).toEqual(['東大 物理', '東大リスニング']);
  });
  it('範囲を全部の年度にしたら消す', () => {
    const p = { ...NO_PICK, yr: [{ k: '共テ 物理', a: 2021, b: 2025 }] };
    expect(setYears(p, '東大 物理', 2010, 2005, [2000, 2010, 2020])).toEqual([...p.yr, { k: '東大 物理', a: 2005, b: 2010 }]);
    expect(setYears(p, '共テ 物理', 2020, 2025, [2020, 2021, 2025])).toEqual([]);
  });
  it('勉強ホームの要約の過去問の候補も、範囲の中の年度から', () => {
    const all = kakoCandidates(sets, byId, []);
    expect(all.find((c) => c.set === 's1')?.y).toBe(2010);
    const inr = kakoCandidates(sets, byId, [], kakoYearOk({ ...NO_PICK, yr: [{ k: '東大 物理', a: 2015, b: 2020 }] }, ckm, byId));
    expect(inr.find((c) => c.set === 's1')?.y).toBe(2020);
  });
  it('毎朝の案作り：範囲の外の共テの候補を外し、範囲の中のまだ解いていない回から始める。頼み方に範囲を書く', () => {
    const used0 = { decks: [], never: [], machigai: null, ky: [{ n: '物理', done: 0, part: 1, total: 4 }], kyCands: ['共テ 物理（解き直し）', '共テ 物理 2020 本試（設問別）'], kyRec: null, sets: [] };
    const m = core.pickMaterials(used0, sp, skm, { ksum: KSUM });
    expect(m.kyCands).toEqual(['共テ 物理（解き直し）', '共テ 物理 2021 本試（設問別）']);
    expect(m.kyStart.map((x: { k: string }) => x.k)).toEqual(['d:p2021h']);
    const t = core.pickText(sp);
    expect(t).toContain('年度の範囲');
    expect(t).toContain('共テの物理 2021〜2025年度');
    expect(t).toContain('東大 物理 2005〜2015年度');
    const text = ['## 「＋ 追加」に出ている候補（…）', '- 東大 物理 2000', '- 東大 物理 2010', '- 共テ 物理 2020 本試（設問別）'].join('\n');
    expect(core.dropDenied(text, sp, skm)).toBe(['## 「＋ 追加」に出ている候補（…）', '- 東大 物理 2010'].join('\n'));
    const deny = (x: string) => !core.pickInRange(sp, core.materialKey(x, skm), x, skm);
    const r = core.cleanOffer({ items: [{ text: '東大 物理 2000', minutes: 60 }, { text: '東大 物理 2010', minutes: 60 }] }, '2026-12-16', 480, [], [], deny);
    expect(r.items).toEqual(['東大 物理 2010']);
  });
  it('「入れてよいもの」を選んでいて、候補が範囲の外の科目も、範囲の中から始める', () => {
    const p = core.readPick({ allow: ['共テ 物理（設問別）'], yr: [{ k: '共テ 物理', a: 2021, b: 2025 }] });
    expect(core.starterKy(KSUM, p).map((x: { k: string }) => x.k)).toEqual(['d:p2021h']);
    expect(core.starterKy(KSUM, core.readPick({ allow: ['共テ 物理（設問別）'] }))).toEqual([]);
  });
});

describe('AI案の要望（2026-12-16）', () => {
  it('要約の要望の見出しは勉強ホームと毎朝の案作りで同じ', () => {
    expect(GOAL_HEAD).toBe(core.GOAL_HEAD);
    expect(core.fallbackDigest({ today: '2026-12-16', goal: '数学は多めに' })).toContain(GOAL_HEAD + '\n\n数学は多めに');
  });
});
