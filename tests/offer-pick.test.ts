import { describe, expect, it } from 'vitest';
// @ts-expect-error 型のない .mjs（tools/claude-offer/core.mjs）
import * as core from '../tools/claude-offer/core.mjs';
import {
  choiceKeys,
  NO_PICK,
  pickAllows,
  pickChoices,
  pickKeyOf,
  pickKeys,
  readKyotsuSum,
  readPick,
  sameKey,
  togglePick,
  triedBases,
} from '../src/today/logic';
import type { KSet } from '../src/kakoset/logic';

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
  const pick = { allow: ['共テ 物理（設問別）', '東大 物理', '旧帝大 化学 京大', '和文英訳 鉄壁 英和'], free: true };
  const sp = core.readPick(pick);
  it('一度も選んでいなければ全部（今までどおり）', () => {
    expect(readPick({ code: 'x' })).toEqual(NO_PICK);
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
    expect(pickAllows({ allow: null, free: false }, null)).toBe(false);
    expect(pickAllows({ allow: null, free: false }, '共テ 生物（設問別）')).toBe(true);
    expect(core.pickAllows(core.readPick({ free: false }), null)).toBe(false);
  });
});

describe('並べるもの・切り替え', () => {
  const c = pickChoices({
    sum: readKyotsuSum(KSUM),
    decks: [
      { group: '英語系暗記カード', label: '和文英訳 鉄壁 英和' },
      { group: '古漢系暗記カード', label: '精選漢文 句形' },
    ],
    machigai: true,
    niji: ['東大 物理'],
  });
  it('共テは記録のある科目だけ、解き方ごと（設問別か大問別・通し・解き直し）', () => {
    expect(c.ky).toEqual([
      { n: '物理', cells: [{ key: '共テ 物理（設問別）', tag: '設問別' }, { key: '共テ 物理（通し）', tag: '通し' }, { key: '共テ 物理（解き直し）', tag: '解き直し' }] },
      { n: '国語', cells: [{ key: '共テ 国語（大問別）', tag: '大問別' }, { key: '共テ 国語（通し）', tag: '通し' }, { key: '共テ 国語（解き直し）', tag: '解き直し' }] },
    ]);
    expect(c.cards.map((g) => g.group)).toEqual(['英語系暗記カード', '古漢系暗記カード', 'まちがいカード']);
  });
  it('初めて切り替えるときは、並べているもの全部から1つ外す。並べていないキーは前の選びのまま残す', () => {
    const keys = choiceKeys(c);
    const a = togglePick(NO_PICK, keys, '共テ 物理（通し）');
    expect(a).not.toContain('共テ 物理（通し）');
    expect(a).toHaveLength(keys.length - 1);
    expect(togglePick({ allow: ['昔の教材'], free: true }, keys, '共テ 物理（通し）')).toEqual(['昔の教材', '共テ 物理（通し）']);
  });
  it('過去問セットの名前は、解いた記録のあるセットだけ', () => {
    const set = (name: string, rec: Record<string, unknown[]>) => ({ id: name, name, rec }) as unknown as KSet;
    expect(triedBases([set('東大 物理 1999–2026', { a: [{ d: '2026-12-01' }] }), set('京大 化学 2000–2026', {})])).toEqual(['東大 物理']);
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
