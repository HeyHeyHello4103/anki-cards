import { describe, expect, it } from 'vitest';
import { dayDetail, dayLabel, kakoDetail, kyotsuDetail, listStats, offerCount } from '../src/lib/userDetail';
import { EMPTY_DAY, type KyotsuSum } from '../src/today/logic';
import type { KSet } from '../src/kakoset/logic';

describe('管理の利用者の詳しい中身', () => {
  it('今日やることは行の写しから済み・未を数える', () => {
    const d = dayDetail('2026-12-12', { ...EMPTY_DAY, snap: [{ l: '英単語', d: true, m: 20 }, { l: '数学', d: false }], at: 5 });
    expect(d.done).toBe(1);
    expect(d.total).toBe(2);
    expect(d.rows[0]).toEqual({ label: '英単語', done: true, mins: 20 });
  });
  it('写しがなければ項目の名前だけ（自分で書いた項目は済みがわかる）', () => {
    const d = dayDetail('2026-12-12', { ...EMPTY_DAY, items: [{ id: 'a', k: 'free', t: '音読', done: true }, { id: 'b', k: 'kyotsu', key: 'd:x', label: '共テ 数学', u: '問', n: 10 }] });
    expect(d.rows).toEqual([{ label: '音読', done: true }, { label: '共テ 数学', done: null }]);
    expect(d.done).toBe(1);
    expect(d.total).toBe(2);
  });
  it('共テは今日解いた回と、科目ごとの解いた回・途中の回', () => {
    const sum: KyotsuSum = {
      day: '2026-12-12',
      subj: [{ s: 'm1', n: '数学Ⅰ', u: '問' }, { s: 'g', n: '地理', u: '大問' }],
      items: [
        { k: 'd:a', l: '共テ 数学Ⅰ 2024', u: '問', n: 20, t: 3, c: false, s: 'm1', g: 'd', w: 1 },
        { k: 'd:b', l: '共テ 数学Ⅰ 2023', u: '問', n: 20, t: 0, c: false, s: 'm1', g: 'd', w: 2 },
        { k: 'r:m1', l: '共テ 数学Ⅰ（解き直し）', u: '問', n: 4, t: 0, c: true, s: 'm1', g: 'r' },
        { k: 'd:c', l: '共テ 地理 2024', u: '大問', n: 6, t: 0, c: false, s: 'g', g: 'd', w: 0 },
      ],
    };
    const k = kyotsuDetail(sum, '2026-12-12');
    expect(k.today).toEqual(['共テ 数学Ⅰ 2024（今日 3問 ／ 20問）']);
    expect(k.subjects).toEqual([{ name: '数学Ⅰ', done: ['共テ 数学Ⅰ 2023'], part: ['共テ 数学Ⅰ 2024'] }]);
    expect(kyotsuDetail(sum, '2026-12-13').today).toEqual([]);
    expect(kyotsuDetail(null, '2026-12-12')).toEqual({ today: [], subjects: [] });
  });
  it('過去問セットは記録の回数と最後の日、記録のないセットは出さない', () => {
    const base = { full: 20, cond: { u: [], s: '', y0: 0, y1: 9999, n: [], kw: '' }, ids: [], skip: [], redo: [], createdAt: 0, updatedAt: 0 };
    const sets = [
      { ...base, id: '1', name: '物理', rec: { a: [{ p: 10, d: '2026-12-01', t: null, m: '' }, { p: 12, d: '2026-12-10', t: null, m: '' }] } },
      { ...base, id: '2', name: '化学', rec: {} },
    ] as KSet[];
    expect(kakoDetail(sets)).toEqual([{ name: '物理', count: 2, last: '2026-12-10' }]);
  });
  it('日付の見出し', () => {
    expect(dayLabel('2026-12-12')).toBe('12/12（土）');
  });
});

describe('管理の利用者の詳しい中身：数', () => {
  it('今日やることの数と、直近7日（今日を含む）でリストを作った日', () => {
    const days: [string, { items?: unknown }][] = [
      ['2026-12-09', { items: [1, 2] }], // 8日前なので数えない
      ['2026-12-10', { items: [1] }],
      ['2026-12-12', { items: [] }], // 空の日は作った日に入れない
      ['2026-12-14', { items: 'x' }], // 形がおかしければ 0
      ['2026-12-16', { items: [1, 2, 3] }],
    ];
    expect(listStats(days, '2026-12-16')).toEqual({ todayItems: 3, listDays: 2 });
    expect(listStats([], '2026-12-16')).toEqual({ todayItems: 0, listDays: 0 });
  });
  it('毎朝の Claude の案は今日の日付のものだけ数える', () => {
    expect(offerCount({ day: '2026-12-16', items: ['a', 'b'] }, '2026-12-16')).toBe(2);
    expect(offerCount({ day: '2026-12-15', items: ['a', 'b'] }, '2026-12-16')).toBe(0);
    expect(offerCount({ day: '2026-12-16', items: 'a' }, '2026-12-16')).toBe(0);
    expect(offerCount(null, '2026-12-16')).toBe(0);
  });
});
