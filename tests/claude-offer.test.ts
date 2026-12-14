import { describe, expect, it } from 'vitest';
// @ts-expect-error 型のない .mjs（tools/claude-offer/core.mjs）
import * as core from '../tools/claude-offer/core.mjs';

const {
  studyDay,
  periodKey,
  fromFields,
  toFields,
  digestText,
  cleanOffer,
  usedTokens,
  fits,
  leftPercent,
  startUsage,
  validCode,
  SCHEMA,
} = core;

const CODE = 'abcdefghijklmnopqrstuvwxyz0123';

describe('学習日（朝4時・日本時間）', () => {
  it('日本時間の朝4時より前は前の日', () => {
    // 2026-12-12 03:59 JST = 2026-12-11 18:59 UTC
    expect(studyDay(Date.UTC(2026, 11, 11, 18, 59))).toBe('2026-12-11');
    // 2026-12-12 04:00 JST
    expect(studyDay(Date.UTC(2026, 11, 11, 19, 0))).toBe('2026-12-12');
    // 毎朝 5:30 JST に動く（20:30 UTC）
    expect(studyDay(Date.UTC(2026, 11, 11, 20, 30))).toBe('2026-12-12');
  });
  it('区切り', () => {
    expect(periodKey('month', '2026-12-12')).toBe('2026-12');
    expect(periodKey('total', '2026-12-12')).toBe('total');
  });
});

describe('Firestore の値', () => {
  it('行って戻る', () => {
    const obj = { day: '2026-12-12', items: ['a', 'b'], n: 3, x: 1.5, on: true, m: { k: 'v' } };
    const back = fromFields(toFields(obj));
    expect(back).toEqual(obj);
  });
  it('整数は文字列で送る', () => {
    expect(toFields({ n: 3 }).n).toEqual({ integerValue: '3' });
  });
});

describe('だれに作るか（前の日にログインした人全員。2026-12-12〜）', () => {
  const today = '2026-12-12';
  it('「毎朝自動で受け取る」はオンが初めの値。オフにした人だけ作らない', () => {
    expect(core.wantsOffer(null)).toBe(true);
    expect(core.wantsOffer({ code: CODE })).toBe(true);
    expect(core.wantsOffer({ code: CODE, auto: true })).toBe(true);
    expect(core.wantsOffer({ code: CODE, auto: false })).toBe(false);
  });
  it('合言葉の形', () => {
    expect(validCode(CODE)).toBe(true);
    expect(validCode('short')).toBe(false);
    expect(validCode('ABC' + CODE)).toBe(false);
    const c = core.newCode((n: number) => new Uint8Array(n).map((_, i) => i * 7));
    expect(validCode(c)).toBe(true);
  });
  it('いちばん新しく使った学習日：時刻は朝4時区切りに直し、なければ日付', () => {
    // 2026-12-12 02:00 JST は 12-11 の学習日
    const at = Date.UTC(2026, 11, 11, 17, 0);
    expect(core.lastActive([{ at }, { day: '2026-12-09' }, null, { day: 'x' }])).toBe('2026-12-11');
    expect(core.lastActive([{ day: '2026-12-10' }, { at: 0, day: '2026-12-12' }])).toBe('2026-12-12');
    expect(core.lastActive([])).toBe('');
  });
  it('前の学習日か今日に使った人だけ', () => {
    expect(core.usedSince('2026-12-11', today)).toBe(true);
    expect(core.usedSince('2026-12-12', today)).toBe(true);
    expect(core.usedSince('2026-12-10', today)).toBe(false);
    expect(core.usedSince('', today)).toBe(false);
  });
  it('要約の文には合言葉を入れない。共テの記録だけでもよい', () => {
    const t = digestText({ home: { day: '2026-12-11', text: '# 今日やること\n- [ ] 東大 物理 2015' } });
    expect(t).toContain('東大 物理 2015');
    expect(t).not.toContain(CODE);
    expect(digestText({ kyotsu: { day: '2026-12-10', md: '数学 60%' } })).toContain('数学 60%');
    expect(digestText(null)).toBe('');
    expect(digestText({ home: { text: '  ' } })).toBe('');
  });
});

describe('記録から数えること（共テ中心か・使ったことのある教材）', () => {
  const today = '2026-12-12';
  const q = (ds: string[]) => JSON.stringify({ hist: ds.map((d) => ({ d })) });
  it('直近7日の共テの記録を数える（7日より前と先の日は数えない）', () => {
    const qDocs = [{ 'c2024m-1-1': q(['2026-12-11', '2026-12-12']), 'c2024m-1-2': q(['2026-12-05', '2026-12-06']) }, { bad: 'x', n: 3 }];
    const tDocs = [{ a1: JSON.stringify({ at: '2026-12-10', dais: [1, 2, 3] }), a2: JSON.stringify({ at: '2026-11-30', dais: [1] }) }];
    expect(core.kyActivity(qDocs, tDocs, today)).toEqual({ days: 4, q: 3, dai: 3 });
    expect(core.kyActivity([], [], today)).toEqual({ days: 0, q: 0, dai: 0 });
  });
  it('共テ中心：2日以上か、30問以上（通しの大問は1つ5問）', () => {
    expect(core.kyFocus({ days: 2, q: 3, dai: 0 })).toBe(true);
    expect(core.kyFocus({ days: 1, q: 30, dai: 0 })).toBe(true);
    expect(core.kyFocus({ days: 1, q: 10, dai: 4 })).toBe(true);
    expect(core.kyFocus({ days: 1, q: 10, dai: 3 })).toBe(false);
    expect(core.kyFocus({ days: 0, q: 0, dai: 0 })).toBe(false);
  });
  it('使ったことのある教材：解いたデッキだけ。一度も解いていないデッキは落とす名前に', () => {
    const now = Date.UTC(2026, 11, 12, 0, 0);
    const reports = {
      wabun: { day: '2026-12-12', at: now - 60_000, decks: { a: { n: '鉄壁 英和', left: 12, last: now - 3_600_000 }, b: { n: '鉄壁 和英', left: 40, last: 0 } } },
      kobun330: { day: '2026-12-01', at: Date.UTC(2026, 11, 1), decks: { k: { n: '古文単語330 日本語訳', left: 5, last: Date.UTC(2026, 11, 1) } } },
    };
    const mcard = { cards: { x: { s: { due: now - 1, lr: now - 86_400_000 } }, y: { bad: 1 }, z: {} } };
    const ksum = {
      items: [{ k: 'd:c2024m', l: '共テ 数学ⅠA 2024 本試（設問別）', c: 1 }, { k: 'd:c2023m', l: '共テ 数学ⅠA 2023 本試（設問別）', c: 0 }],
      cat: [{ n: '数学ⅠA', ex: [{ w: 2 }, { w: 1 }, { w: 0 }] }, { n: '物理', ex: [{ w: 0 }] }],
    };
    const sets = [
      { name: '東大 物理 2001–2026', rec: { p1: [{ d: '2026-12-10' }], p2: [] } },
      { name: '京大 化学', rec: {} },
    ];
    const m = core.usedMaterials({ reports, mcard, ksum, sets }, today, now);
    expect(m.decks.map((d: { label: string }) => d.label)).toEqual(['和文英訳 鉄壁 英和', '古文単語330 日本語訳']);
    expect(m.decks[0].left).toBe(12);
    expect(m.decks[1].left).toBeNull();
    expect(m.never).toEqual(['和文英訳 鉄壁 和英']);
    expect(m.machigai).toEqual({ lastDay: '2026-12-11', left: 2 });
    expect(m.ky).toEqual([{ n: '数学ⅠA', done: 1, part: 1, total: 3 }]);
    expect(m.kyCands).toEqual(['共テ 数学ⅠA 2024 本試（設問別）']);
    expect(m.sets).toEqual([{ base: '東大 物理', n: 1, last: '2026-12-10' }]);
    const f = core.factsText({ days: 3, q: 40, dai: 0 }, m);
    expect(f).toContain('方針：共通テスト中心');
    expect(f).toContain('暗記カード：和文英訳 鉄壁 英和');
    expect(f).not.toContain('鉄壁 和英');
    expect(f).not.toContain('京大 化学');
    expect(f).not.toContain('共通テスト過去問：物理');
    expect(core.factsText({ days: 0, q: 0, dai: 0 }, m)).toContain('方針：記録に合わせる');
  });
  it('共テ側のまとめが古くても、共テの記録があれば使った教材に入れる', () => {
    const m = core.usedMaterials({ ksum: { day: today, items: [{ l: '共テ 化学 2021 追試（設問別）', c: 1 }] }, kyEver: { days: 9, q: 352, dai: 0 } }, today, Date.now());
    expect(core.hasMaterial('', m)).toBe(true);
    const f = core.factsText({ days: 6, q: 352, dai: 0 }, m);
    expect(f).toContain('共通テスト過去問演習（これまで 設問 352問・通し 0大問）');
    expect(f).toContain('共テの候補（kyotsu に名前のまま書く）：共テ 化学 2021 追試（設問別）');
    expect(core.usedMaterials({ kyEver: { days: 0, q: 0, dai: 0 } }, today, Date.now()).kyRec).toBeNull();
  });
  it('教材が何もなく要約もない人には作らない', () => {
    const m = core.usedMaterials({}, today, Date.now());
    expect(core.factsText({ days: 0, q: 0, dai: 0 }, m)).toContain('- まだありません');
    expect(core.hasMaterial('', m)).toBe(false);
    expect(core.hasMaterial('要約', m)).toBe(true);
  });
  it('古い要約から、一度も解いていない過去問セットの候補を外す（共テの候補はそのまま）', () => {
    const text = [
      '# 勉強ホームの今日やること',
      '- [ ] 東大 物理 2015（過去問セット）',
      '',
      '## 「＋ 追加」に出ている候補（この名前のまま…）',
      '- 東大 物理 2016',
      '- 京大 化学 2001',
      '- 共テ 数学ⅠA 2024 本試（設問別）',
      '',
      '## 過去問セットの進み具合',
      '- 東大 物理：解いた年度 2015',
    ].join('\n');
    const out = core.dropUntriedKako(text, ['東大 物理']);
    expect(out).toContain('- 東大 物理 2016');
    expect(out).not.toContain('京大 化学 2001');
    expect(out).toContain('- 共テ 数学ⅠA 2024 本試（設問別）');
    expect(out).toContain('- [ ] 東大 物理 2015（過去問セット）');
  });
  it('要約がない人の分：平日・休日の行と共テの候補と前の日のリスト', () => {
    const t = core.fallbackDigest({
      today,
      goal: '共テで8割',
      kinds: { '2026-12-12': 'w' },
      snap: { day: '2026-12-11', rows: [{ l: '和文英訳 鉄壁 英和', d: true, m: 30 }] },
      ksum: { items: [{ l: '共テ 数学ⅠA 2024 本試（設問別）', c: 1 }] },
    });
    expect(core.dayKind(today, t)).toBe('w');
    expect(t).toContain('共テで8割');
    expect(t).toContain('- [x] 和文英訳 鉄壁 英和（目安 30分）');
    expect(t).toContain('- 共テ 数学ⅠA 2024 本試（設問別）');
    expect(core.dayKind(today, core.fallbackDigest({ today }))).toBe('h');
  });
  it('頼み方に、使ったことのない教材を入れないことと共テ中心の方針を書く', () => {
    expect(core.SYSTEM).toContain('一度も使ったことのない教材');
    expect(core.SYSTEM).toContain('共通テスト中心');
  });
  it('一度も解いていない暗記カードの名前は答えから落とす', () => {
    const r = cleanOffer({ items: [{ text: '和文英訳 鉄壁 和英', minutes: 30 }, { text: '和文英訳 鉄壁 英和', minutes: 30 }] }, today, 480, ['和文英訳 鉄壁 和英']);
    expect(r.items).toEqual(['和文英訳 鉄壁 英和']);
  });
});

describe('答えの整え方（firestore.rules の inbox の形）', () => {
  it('1〜8個、60字まで、重ならない', () => {
    const items = Array.from({ length: 10 }, (_, i) => `項目${i}`);
    const r = cleanOffer({ items: [...items, '項目0', '  ', 'x'.repeat(80)], note: 'がんばろう' }, '2026-12-12');
    expect(r.items).toHaveLength(8);
    expect(r.day).toBe('2026-12-12');
    expect(r.note).toBe('がんばろう');
    expect(cleanOffer({ items: ['y'.repeat(80)], note: '' }, '2026-12-12').items[0]).toHaveLength(60);
  });
  it('空なら書かない・note が空なら入れない', () => {
    expect(cleanOffer({ items: [], note: 'x' }, '2026-12-12')).toBeNull();
    expect(cleanOffer(null, '2026-12-12')).toBeNull();
    expect('note' in cleanOffer({ items: ['a'], note: ' ' }, '2026-12-12')).toBe(false);
  });
  it('目安つきの項目：並びはそのまま、mins は同じ並び（わからない分は 0、上限 480）', () => {
    const r = cleanOffer({ items: [{ text: '東大 化学 2016', minutes: 100.4 }, { text: '東大 化学 2016', minutes: 5 }, { text: '和文英訳 東大', minutes: 0 }, { text: '通し', minutes: 900 }], note: '' }, '2026-12-12');
    expect(r.items).toEqual(['東大 化学 2016', '和文英訳 東大', '通し']);
    expect(r.mins).toEqual([100, 0, 480]);
    expect('mins' in cleanOffer({ items: ['a', 'b'], note: '' }, '2026-12-12')).toBe(false);
  });
  it('項目は text と minutes', () => {
    expect(SCHEMA.properties.items.items.required).toEqual(['text', 'minutes']);
  });
  it('スキーマは items と note', () => {
    expect(SCHEMA.required).toEqual(['items', 'kyotsu', 'note']);
    expect(SCHEMA.additionalProperties).toBe(false);
  });
});

describe('トークンの上限', () => {
  it('使った数は入力・キャッシュ・出力の合計', () => {
    expect(usedTokens({ input_tokens: 100, output_tokens: 50, cache_creation_input_tokens: null, cache_read_input_tokens: 7 })).toBe(157);
    expect(usedTokens(undefined)).toBe(0);
  });
  it('入力と答えの最大の長さを足しても上限に収まるときだけ頼む', () => {
    expect(fits(0, 10000, 2000, 3000)).toBe(true);
    expect(fits(5000, 10000, 2000, 3000)).toBe(true);
    expect(fits(5001, 10000, 2000, 3000)).toBe(false);
  });
  it('残りの割合', () => {
    expect(leftPercent(0, 1000)).toBe(100);
    expect(leftPercent(250, 1000)).toBe(75);
    expect(leftPercent(1200, 1000)).toBe(0);
    expect(leftPercent(10, 0)).toBe(0);
  });
  it('月が変わったら0から、同じ月なら続きから', () => {
    expect(startUsage({ period: '2026-11', used: 900, calls: 9 }, '2026-12', 1000, 'month')).toMatchObject({ used: 0, calls: 0 });
    expect(startUsage({ period: '2026-12', used: 900, calls: 9 }, '2026-12', 1000, 'month')).toMatchObject({ used: 900, calls: 9, limit: 1000 });
    expect(startUsage(null, 'total', 1000, 'total')).toMatchObject({ used: 0, period: 'total' });
  });
});

describe('平日・休日の上限', () => {
  it('要約の行から今日の平日・休日を読む。なければ土日で決める', () => {
    const text = '## 勉強ホームの要約\n\n# 平日と休日\n\n- 2026-12-11（金）：平日（上限 8時間）\n- 2026-12-14（月）：休日（上限 16時間）（本人が選んだ）';
    expect(core.dayKind('2026-12-14', text)).toBe('h');
    expect(core.dayKind('2026-12-11', text)).toBe('w');
    expect(core.dayKind('2026-12-12', '')).toBe('h');
    expect(core.dayKind('2026-12-15', 'なし')).toBe('w');
    expect(core.DAY_CAP).toEqual({ w: 480, h: 960 });
  });
  it('依頼文に平日・休日と上限を書く', () => {
    expect(core.userPrompt('2026-12-12', '要約', 'h')).toContain('休日です');
    expect(core.userPrompt('2026-12-12', '要約', 'h')).toContain('16時間（960分）以内');
    expect(core.userPrompt('2026-12-11', '要約')).toContain('8時間（480分）以内');
  });
  it('上限を超える項目は順に落とす（先頭は残す）', () => {
    const raw = { items: [{ text: 'A', minutes: 300 }, { text: 'B', minutes: 200 }, { text: 'C', minutes: 150 }, { text: 'D', minutes: 0 }], note: '' };
    expect(core.cleanOffer(raw, '2026-12-11', 480)).toEqual({ day: '2026-12-11', items: ['A', 'C', 'D'], mins: [300, 150, 0] });
    expect(core.cleanOffer(raw, '2026-12-12', 960)?.items).toEqual(['A', 'B', 'C', 'D']);
    expect(core.cleanOffer({ items: [{ text: 'X', minutes: 600 }, { text: 'Y', minutes: 10 }] }, '2026-12-11', 480)).toEqual({ day: '2026-12-11', items: ['X'], mins: [480] });
  });
});

describe('共テの行は勉強ホームの案に入れず、共テ専用の案（kyoffer）に分ける（2026-12-13〜）', () => {
  it('勉強ホームの案から共テの回・解き直し・「共テ」の復習の文を外す', () => {
    const raw = {
      items: [
        { text: '東大 化学 2014', minutes: 300 },
        { text: '共テ 化学 2021 本試（設問別）', minutes: 60 },
        { text: '和文英訳 鉄壁', minutes: 150 },
        { text: '共テ地理の解き直し', minutes: 30 },
      ],
      note: '',
    };
    expect(core.cleanOffer(raw, '2026-12-11', 480)).toEqual({ day: '2026-12-11', items: ['東大 化学 2014', '和文英訳 鉄壁'], mins: [300, 150] });
    expect(core.KY_LABEL.test('共テ 物理 2025 本試（通し）')).toBe(true);
    expect(core.KY_LABEL.test('共テ 地理総合，地理探究（解き直し）')).toBe(true);
    expect(core.isKyRow('共テ地理の解き直し')).toBe(true);
    expect(core.isKyRow('共通テスト対策の計画を立てる')).toBe(false);
    expect(core.cleanOffer({ items: [{ text: '共テ 国語（解き直し）', minutes: 40 }] }, '2026-12-11', 480)).toBeNull();
  });
  it('共テ専用の案は候補の名前と同じ行だけ、目安つきで4つまで。上限・×が続いた教材も見る', () => {
    const cands = ['共テ 化学 2021 本試（設問別）', '共テ 地理（解き直し）', '共テ 物理 2025 本試（通し）', '共テ 国語 2020 本試（大問別）', '共テ 数学ⅠA 2024 本試（設問別）'];
    const raw = {
      kyotsu: [
        { text: '共テ 化学 2021 本試（設問別）', minutes: 60 },
        { text: '共テ化学の解き直し', minutes: 30 },
        { text: '共テ  地理（解き直し）', minutes: 400 },
        { text: '共テ 化学 2021 本試（設問別）', minutes: 10 },
        { text: '共テ 物理 2025 本試（通し）', minutes: 0 },
        { text: '共テ 国語 2020 本試（大問別）', minutes: 40 },
        { text: '共テ 数学ⅠA 2024 本試（設問別）', minutes: 40 },
      ],
    };
    expect(core.cleanKy(raw, '2026-12-13', cands)).toEqual({
      day: '2026-12-13',
      items: ['共テ 化学 2021 本試（設問別）', '共テ 地理（解き直し）', '共テ 物理 2025 本試（通し）', '共テ 国語 2020 本試（大問別）'],
      mins: [60, 180, 0, 40],
    });
    expect(core.cleanKy(raw, '2026-12-13', cands, 100)?.items).toEqual(['共テ 化学 2021 本試（設問別）', '共テ 物理 2025 本試（通し）', '共テ 国語 2020 本試（大問別）']);
    expect(core.cleanKy(raw, '2026-12-13', cands, Infinity, [core.offerKey('共テ 化学 2021 本試（設問別）')])?.items[0]).toBe('共テ 地理（解き直し）');
    expect(core.cleanKy({ kyotsu: [] }, '2026-12-13', cands)).toBeNull();
    expect(core.cleanKy({ items: [] }, '2026-12-13', cands)).toBeNull();
    expect(core.kyTotal(core.cleanKy(raw, '2026-12-13', cands))).toBe(280);
    expect(core.kyTotal(null)).toBe(0);
  });
  it('頼み方に、共テの行は kyotsu に分けて書くことを書く', () => {
    expect(core.SYSTEM).toContain('kyotsu');
    expect(core.SYSTEM).toContain('items に入れない');
    expect(SCHEMA.properties.kyotsu.items.required).toEqual(['text', 'minutes']);
  });
});

describe('案への返事（○×）を次の案に効かせる（2026-12-12「ずっと×なら頻度を減らし、それでもずっとなら出さない」）', () => {
  const off = (day: string, items: string[], took: string[], fix = true) => ({ day, off: { sig: [day, ...items].join('\n'), took, skip: took.length === 0, fix } });
  const days = [
    off('2026-11-01', ['東大 物理 2014'], ['東大 物理 2014']),
    off('2026-12-13', ['東大 物理 2015', '和文英訳 鉄壁 英和'], ['和文英訳 鉄壁 英和']),
    off('2026-12-14', ['東大 物理 2016', '和文英訳 鉄壁 英和'], []),
    off('2026-12-15', ['東大 物理 2016'], ['東大 物理 2016'], false),
    off('2026-12-16', ['東大 物理 2016'], []),
    off('2026-12-17', ['東大 物理 2016', '共テ 物理 2020 本試（設問別）'], ['共テ 物理 2020 本試（設問別）']),
    off('2026-12-18', ['東大 物理 2016', '共テ 物理 2021 追試（設問別）', '地理 統計の指標'], []),
    off('2026-12-19', ['東大 物理 2017', '地理 統計の指標'], []),
    { day: '2026-12-19x', off: null },
  ];
  it('同じ教材のキー：年度と本試・追試を落とす', () => {
    expect(core.offerKey('東大 物理 2015')).toBe('東大 物理');
    expect(core.offerKey('共テ 物理 2020 本試（設問別）')).toBe('共テ 物理（設問別）');
    expect(core.offerKey('共テ 2024 追試 国語（大問別）')).toBe('共テ 国語（大問別）');
    expect(core.offerKey('共テ 2026 本試 国語（通し）')).toBe('共テ 国語（通し）');
    expect(core.offerKey('和文英訳 鉄壁 英和')).toBe('和文英訳 鉄壁 英和');
  });
  it('決めた日だけ、直近4週間の返事を教材ごとに数える（○で続けての×は0に戻る）', () => {
    const st = core.replyStats(days, '2026-12-20');
    expect(st.get('東大 物理')).toEqual({ label: '東大 物理 2017', offered: 6, took: 0, streak: 6, last: '2026-12-19' });
    expect(st.get('和文英訳 鉄壁 英和')).toMatchObject({ offered: 2, took: 1, streak: 1 });
    expect(st.get('共テ 物理（設問別）')).toMatchObject({ offered: 2, took: 1, streak: 1 });
    expect(st.get('地理 統計の指標')).toMatchObject({ offered: 2, took: 0, streak: 2, last: '2026-12-19' });
    expect(core.replyStats(days, '2026-12-14').get('東大 物理')).toMatchObject({ offered: 1, took: 0, streak: 1 });
  });
  it('続けて×が5回で出さない。2回からは×の回数と同じ日数だけ間をあける', () => {
    const b = core.blockedKeys(core.replyStats(days, '2026-12-20'), '2026-12-20');
    expect(b.stop).toEqual(['東大 物理']);
    expect(b.rest).toEqual(['地理 統計の指標']);
    // 2日たてば、間をあけた分はまた出せる
    expect(core.blockedKeys(core.replyStats(days, '2026-12-21'), '2026-12-21').rest).toEqual([]);
  });
  it('頼み方に返事の節を付け、答えからも落とす', () => {
    const st = core.replyStats(days, '2026-12-20');
    const b = core.blockedKeys(st, '2026-12-20');
    const t = core.replyText(st, b);
    expect(t).toContain('今日は出さない（続けて5回以上×）：東大 物理 2017');
    expect(t).toContain('今日は出さない（×が続いたので間をあけている）：地理 統計の指標');
    expect(t).toContain('- 和文英訳 鉄壁 英和：○1 ×1');
    expect(core.replyText(new Map(), { stop: [], rest: [] })).toBe('');
    const r = cleanOffer({ items: [{ text: '東大 物理 2018', minutes: 60 }, { text: '地理 統計の指標', minutes: 20 }, { text: '和文英訳 鉄壁 英和', minutes: 30 }] }, '2026-12-20', 480, [], [...b.stop, ...b.rest]);
    expect(r.items).toEqual(['和文英訳 鉄壁 英和']);
    expect(core.SYSTEM).toContain('「今日は出さない」');
  });
  it('要約の候補からも、今日は出さない教材を外す', () => {
    const text = ['## 「＋ 追加」に出ている候補（…）', '- 東大 物理 2018', '- 共テ 物理 2022 本試（設問別）', '- 共テ 化学 2022 本試（設問別）', '', '- 東大 物理 2018（今日やることの行）'].join('\n');
    const out = core.dropUntriedKako(text, ['東大 物理'], ['東大 物理', '共テ 物理（設問別）']);
    expect(out.split('\n').slice(0, 2)).toEqual(['## 「＋ 追加」に出ている候補（…）', '- 共テ 化学 2022 本試（設問別）']);
    expect(out).toContain('- 東大 物理 2018（今日やることの行）');
  });
});

describe('共通テスト側で案の一部だけ答えた日（2026-12-13〜。off.no あり・fix なし）', () => {
  it('答えた案だけ数える（○は took、×は no）', () => {
    const days = [{ day: '2026-12-13', off: { sig: ['2026-12-13', '和文英訳 東大', '共テ 2020 本試 国語（大問別）', '共テ 地理（解き直し）'].join('\n'), took: ['共テ 2020 本試 国語（大問別）'], no: ['共テ 地理（解き直し）'], skip: false, fix: false } }];
    const st = core.replyStats(days, '2026-12-14');
    expect(st.get('和文英訳 東大')).toBeUndefined();
    expect(st.get('共テ 国語（大問別）')).toMatchObject({ offered: 1, took: 1, streak: 0 });
    expect([...st.values()].find((v) => v.label === '共テ 地理（解き直し）')).toMatchObject({ offered: 1, took: 0, streak: 1 });
  });
});

describe('共テ専用の案に行ごとの回の見出しを付ける（2026-12-14）', () => {
  it('候補の k・u・n を同じ並びで付け、見つからない行は null', () => {
    const cands = [
      { k: 'd:k2021', l: '共テ 化学 2021 本試（設問別）', u: '問', n: 30.4, c: 1 },
      { k: 'r:chiri', l: '共テ 地理（解き直し）', u: '問', n: 40 },
    ];
    expect(core.kyIts(['共テ 地理（解き直し）', '共テ 物理 2025 本試（通し）', '共テ 化学 2021 本試（設問別）'], cands)).toEqual([
      { k: 'r:chiri', u: '問', n: 40 },
      null,
      { k: 'd:k2021', u: '問', n: 30 },
    ]);
    expect(core.kyIts(['x'], cands)).toBeNull();
    expect(core.kyIts(['x'], null)).toBeNull();
  });
});
