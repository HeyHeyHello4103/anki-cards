import { describe, expect, it } from 'vitest';
import {
  backupDocs,
  backupFile,
  backupStatus,
  countAnswers,
  countCards,
  countStates,
  isEmptySnapshot,
  makeLight,
  makeMeta,
  oldUserFields,
  sameSnapshot,
  splitBackup,
  stable,
  type OldSnapshot,
} from '../src/lib/oldCardsPlan';

const snap = (): OldSnapshot => ({
  catalog: { subjects: [{ id: 'en', name: '英語', units: [], count: 3 }], total: 3, updatedAt: 1 },
  cards: {
    c1: { s: 'en', c: [{ id: 'a', f: '表', b: '裏' }, { id: 'b', f: 'x', b: 'y' }] },
    c2: { s: 'en', c: [{ id: 'c', f: 'p', b: 'q' }] },
  },
  states: { c1: { c: { a: { due: 1 }, b: { due: 2 } } } },
  user: { act: { '2026-11-10': { n: 5, a: 4, nw: 1 } }, sum: { last: 9, total: 232, subj: { en: { m: 1 } } } },
});

describe('旧暗記カードの片付け（バックアップの計算）', () => {
  it('バックアップの文書に書いて読み戻すと、元とまったく同じ', () => {
    const s = snap();
    const docs = backupDocs(s);
    expect(docs.map(([id]) => id)).toEqual(['catalog', 'card_c1', 'card_c2', 'state_c1', 'user']);
    const meta = makeMeta(s, 100);
    const back = splitBackup([...docs, ['meta', { ...meta }]]);
    expect(sameSnapshot(back.snap, s)).toBe(true);
    expect(back.meta).toEqual(meta);
  });

  it('件数を数える', () => {
    const s = snap();
    expect(countCards(s)).toBe(3);
    expect(countStates(s)).toBe(2);
    expect(countAnswers(s)).toBe(232);
    expect(makeMeta(s, 1)).toMatchObject({ cards: ['c1', 'c2'], states: ['c1'], cardCount: 3, stateCount: 2, answers: 232 });
  });

  it('キーの順が違っても同じとみなし、中身が1か所でも違えば違うとみなす', () => {
    const a = snap();
    const b = snap();
    b.cards = { c2: b.cards.c2, c1: b.cards.c1 };
    expect(stable(a)).toBe(stable(b));
    expect(sameSnapshot(a, b)).toBe(true);
    const c = snap();
    (c.cards.c2.c as { b: string }[])[0].b = 'Q';
    expect(sameSnapshot(a, c)).toBe(false);
    const e = snap();
    delete e.states.c1;
    expect(sameSnapshot(a, e)).toBe(false);
    const f = snap();
    f.catalog = null;
    expect(sameSnapshot(a, f)).toBe(false);
  });

  it('users/{uid} からは act と sum だけを取り、settings・名前・メールは入れない（settings はまちがいカードが読む）', () => {
    expect(oldUserFields({ act: 1, sum: 2, settings: { examDate: 'x' }, email: 'e', name: 'n' })).toEqual({ act: 1, sum: 2 });
    expect(oldUserFields({ settings: {} })).toEqual({});
    expect(oldUserFields(undefined)).toEqual({});
  });

  it('何も残っていないかを判定する', () => {
    expect(isEmptySnapshot({ catalog: null, cards: {}, states: {}, user: {} })).toBe(true);
    expect(isEmptySnapshot(snap())).toBe(false);
    expect(isEmptySnapshot({ catalog: null, cards: {}, states: {}, user: { sum: {} } })).toBe(false);
  });

  it('meta の形が壊れていれば取れていないとみなす', () => {
    expect(splitBackup([['meta', { at: 'x' }]]).meta).toBeNull();
    expect(splitBackup([]).meta).toBeNull();
  });

  it('ファイルに保存する中身は meta とデータを含む JSON', () => {
    const s = snap();
    const j = JSON.parse(backupFile(makeMeta(s, 5), s));
    expect(j.kind).toBe('anki-cards-oldcards-backup');
    expect(j.meta.cardCount).toBe(3);
    expect(sameSnapshot(j.data, s)).toBe(true);
  });
});

describe('旧暗記カード：開いたときの見出し（中身は読まない）', () => {
  it('枚数は catalog/main の total、総回答は users/{uid}.sum.total', () => {
    const s = snap();
    const l = makeLight(s.catalog, Object.keys(s.cards).length, { email: 'a@b.c', ...s.user }, null);
    expect(l.hasOld).toBe(true);
    expect(l.cardCount).toBe(3);
    expect(l.chunks).toBe(Object.keys(s.cards).length);
    expect(l.answers).toBe(countAnswers(s));
    expect(l.meta).toBeNull();
    expect(backupStatus(l)).toBe('none');
  });
  it('catalog も cards もなければ旧カードはない', () => {
    const l = makeLight(null, 0, undefined, null);
    expect(l.hasOld).toBe(false);
    expect(l.cardCount).toBe(0);
    expect(l.answers).toBe(0);
  });
  it('バックアップの文書の数と総回答がいまと同じなら取得済み、違えば取り直し', () => {
    const s = snap();
    const meta = makeMeta(s, 100);
    const chunks = Object.keys(s.cards).length;
    expect(backupStatus(makeLight(s.catalog, chunks, s.user, meta))).toBe('taken');
    // カードの文書が増えた
    expect(backupStatus(makeLight(s.catalog, chunks + 1, s.user, meta))).toBe('stale');
    // バックアップのあとに旧カードを解いて総回答が増えた
    const more = { ...s.user, sum: { ...(s.user.sum as object), total: countAnswers(s) + 1 } };
    expect(backupStatus(makeLight(s.catalog, chunks, more, meta))).toBe('stale');
  });
  it('消したあとのバックアップは「まだ取っていない」扱い（片付け済みの表示は meta から）', () => {
    const s = snap();
    const l = makeLight(null, 0, undefined, { ...makeMeta(s, 100), deletedAt: 200 });
    expect(l.hasOld).toBe(false);
    expect(l.meta?.deletedAt).toBe(200);
    expect(backupStatus(l)).toBe('none');
  });
  it('形のおかしい meta は無いものとして扱う', () => {
    expect(makeLight(null, 0, undefined, { at: 'x' }).meta).toBeNull();
  });
});
