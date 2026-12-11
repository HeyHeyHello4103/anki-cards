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
