import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 1つ戻る（2026-12-25。利用者の要望「押し間違えて定着済みにしてしまうことがある」）：直前の評価を取り消して、そのカードの答えの面に戻る。
// 暗記カードの4ページ（英語・古文漢文・地理・一問一答）とまちがいカードで同じ動き。docs/DESIGN.md
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const DAY = 86400000;
type R = { last?: number; due?: number; iv?: number; [k: string]: unknown };

describe('cardCore：取り消した記録をアカウントから取り込まない', () => {
  it('takeRemote：last が新しいほう。取り消した記録（last が undoneAt まで）は取り込まない', () => {
    expect(CC.takeRemote(undefined, { last: 5 })).toBe(true);
    expect(CC.takeRemote({ last: 5 }, { last: 6 })).toBe(true);
    expect(CC.takeRemote({ last: 5 }, { last: 5 })).toBe(false);
    expect(CC.takeRemote({ last: 6 }, { last: 5 })).toBe(false);
    // 取り消した記録（last 10）はこの端末に記録がなくても取り込まない。そのあと（別の端末で）解いた記録は取り込む
    expect(CC.takeRemote(undefined, { last: 10 }, 10)).toBe(false);
    expect(CC.takeRemote({ last: 3 }, { last: 10 }, 10)).toBe(false);
    expect(CC.takeRemote({ last: 3 }, { last: 11 }, 10)).toBe(true);
    expect(CC.takeRemote(undefined, { last: 11 }, 10)).toBe(true);
  });

  it('snapRecs・restoreRecs：評価する前の記録に戻す（はじめてのカードは消す）。付けた記録の last を覚える', () => {
    const prev = { ef: 2.5, iv: 3, reps: 2, due: 100, last: 50 };
    const srs: Record<string, R> = { a: prev };
    const snap = CC.snapRecs(srs, ['a', 'b', 'c']);
    expect(snap).toEqual({ a: prev, b: null, c: null });
    srs.a = { ...prev, iv: 7, due: 700, last: 90, fx: 1 };   // 定着済みにした
    srs.b = { iv: 7, due: 700, last: 90 };                   // はじめてのカード（意味ごとの記録など）
    const undone: CC.Undone = {};
    expect(CC.restoreRecs(srs, snap, undone)).toBe(true);
    expect(srs).toEqual({ a: prev });
    expect(undone).toEqual({ a: 90, b: 90 });
    expect(srs.a).not.toBe(prev);   // 写しから戻す（写しをあとで変えても記録は変わらない）
    // 変えていない記録はそのまま（覚えもしない）
    expect(CC.restoreRecs(srs, CC.snapRecs(srs, ['a']), undone)).toBe(false);
    expect(undone).toEqual({ a: 90, b: 90 });
    // 解いた時刻のない古い記録は、覚えに入れない。評価したあとに消えていた記録も戻す
    const old: Record<string, R> = { x: { iv: 3, due: 5 } }, none: CC.Undone = {};
    expect(CC.restoreRecs(old, { x: null, y: prev }, none)).toBe(true);
    expect([old, none]).toEqual([{ y: prev }, {}]);
  });

  it('pruneUndone：解き直して新しい記録になったもの・30日たったものを消す', () => {
    const now = 1000 * DAY;
    const undone: CC.Undone = { a: now - DAY, b: now - DAY, c: now - 31 * DAY, d: now - DAY };
    const srs: Record<string, R> = { a: { last: now - 10 }, b: { last: now - 2 * DAY } };
    expect(CC.pruneUndone(undone, srs, now)).toBe(true);
    expect(undone).toEqual({ b: now - DAY, d: now - DAY });
    expect(CC.pruneUndone(undone, srs, now)).toBe(false);
    // ちょうど30日・取り消したのと同じ時刻の記録（アカウントに残っていた分）では、まだ消さない
    const edge: CC.Undone = { e: now - 30 * DAY, f: now - DAY };
    expect(CC.pruneUndone(edge, { f: { last: now - DAY } }, now)).toBe(false);
    expect(CC.pruneUndone(edge, {}, now + 1)).toBe(true);
    expect(edge).toEqual({ f: now - DAY });
  });
});

describe('まちがいカードの1つ戻る', () => {
  it('評価の前の記録（s）を覚え、戻すときは s だけを置きかえる（はじめてのカードは s を消す）', () => {
    const app = read('src/machigai/MachigaiApp.tsx');
    const store = read('src/machigai/store.ts');
    expect(app).toContain("undoRef.current = [...undoRef.current.slice(-19), { id, s: c.s }];");
    expect(app).toContain('report(putState(uid, u.id, u.s));');
    expect(app).toContain('1つ戻る<kbd className="kb">Backspace</kbd>');
    // Enter の「できた」も評価ボタンと同じ grade を通る（戻れるように）
    expect(app).toContain('else grade(Rating.Good);');
    expect(app).not.toContain('Rating.Good, t2, exam');
    expect(store).toContain("return updateDoc(ref(uid), new FieldPath('cards', id, 's'), s ?? deleteField());");
  });
});
