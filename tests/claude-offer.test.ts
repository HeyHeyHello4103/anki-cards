import { describe, expect, it } from 'vitest';
// @ts-expect-error 型のない .mjs（tools/claude-offer/core.mjs）
import * as core from '../tools/claude-offer/core.mjs';

const {
  studyDay,
  periodKey,
  fromFields,
  toFields,
  pickDigest,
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

describe('だれに作るか', () => {
  const today = '2026-12-12';
  const digest = { home: { day: '2026-12-11', text: '# 今日やること\n- [ ] 東大 物理 2015' } };
  it('オンで合言葉があり、要約が新しい人だけ', () => {
    const r = pickDigest({ code: CODE, auto: true }, digest, today);
    expect(r.code).toBe(CODE);
    expect(r.text).toContain('東大 物理 2015');
    expect(r.text).not.toContain(CODE);
  });
  it('オフ・合言葉なし・短い合言葉は作らない', () => {
    expect(pickDigest({ code: CODE }, digest, today).skip).toBe('off');
    expect(pickDigest({ code: CODE, auto: false }, digest, today).skip).toBe('off');
    expect(pickDigest({ auto: true }, digest, today).skip).toBe('off');
    expect(pickDigest({ code: 'short', auto: true }, digest, today).skip).toBe('off');
    expect(validCode('ABC' + CODE)).toBe(false);
  });
  it('要約がない・1週間より古いときは作らない', () => {
    expect(pickDigest({ code: CODE, auto: true }, null, today).skip).toBe('nodigest');
    expect(pickDigest({ code: CODE, auto: true }, { home: { day: '2026-12-01', text: 'x' } }, today).skip).toBe('stale');
  });
  it('共通テストの記録だけでも作る', () => {
    const r = pickDigest({ code: CODE, auto: true }, { kyotsu: { day: '2026-12-10', md: '数学 60%' } }, today);
    expect(r.text).toContain('数学 60%');
  });
  it('長い要約は切る', () => {
    const r = pickDigest({ code: CODE, auto: true }, { home: { day: today, text: 'あ'.repeat(20000) } }, today);
    expect(r.text.length).toBeLessThan(12100);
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
    expect(SCHEMA.required).toEqual(['items', 'note']);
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

describe('共通テストの回は目安を付けない（本人が時間を入れる）', () => {
  it('共テの回は minutes を 0 にし、上限では1つ60分と見込む', () => {
    const raw = {
      items: [
        { text: '東大 化学 2014', minutes: 300 },
        { text: '共テ 化学 2021 本試（設問別）', minutes: 60 },
        { text: '和文英訳 鉄壁', minutes: 150 },
        { text: '共テ地理の解き直し', minutes: 30 },
      ],
      note: '',
    };
    expect(core.cleanOffer(raw, '2026-12-11', 480)).toEqual({ day: '2026-12-11', items: ['東大 化学 2014', '共テ 化学 2021 本試（設問別）', '共テ地理の解き直し'], mins: [300, 0, 30] });
    expect(core.KY_LABEL.test('共テ 物理 2025 本試（通し）')).toBe(true);
    expect(core.KY_LABEL.test('共テ地理の解き直し')).toBe(false);
    expect(core.KY_LABEL.test('共テ 地理総合，地理探究（解き直し）')).toBe(true);
    const r2 = core.cleanOffer({ items: [{ text: '共テ 国語（解き直し）', minutes: 40 }] }, '2026-12-11', 480);
    expect(r2.items).toEqual(['共テ 国語（解き直し）']);
    expect(r2.mins).toBeUndefined();
  });
  it('頼み方に、共テの回は中身で選び minutes を 0 にすることを書く', () => {
    expect(core.SYSTEM).toContain('minutes は 0');
  });
});
