import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 1つ戻る（2026-12-25。利用者の要望「押し間違えて定着済みにしてしまうことがある」）：直前の評価を取り消して、そのカードの答えの面に戻る。
// 暗記カードの4ページ（英語・古文漢文・地理・一問一答）とまちがいカードで同じ動き。docs/DESIGN.md
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'] as const;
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
  });

  it('pruneUndone：解き直して新しい記録になったもの・30日たったものを消す', () => {
    const now = 1000 * DAY;
    const undone: CC.Undone = { a: now - DAY, b: now - DAY, c: now - 31 * DAY, d: now - DAY };
    const srs: Record<string, R> = { a: { last: now - 10 }, b: { last: now - 2 * DAY } };
    expect(CC.pruneUndone(undone, srs, now)).toBe(true);
    expect(undone).toEqual({ b: now - DAY, d: now - DAY });
    expect(CC.pruneUndone(undone, srs, now)).toBe(false);
  });
});

/** ページの本体から、名前の付いた処理の文字を取り出す */
const fnSrc = (page: string, name: string) => {
  const m = new RegExp('\\nfunction ' + name + '\\([^)]*\\)\\{[\\s\\S]*?\\n\\}').exec(page) ?? new RegExp('\\nfunction ' + name + '\\([^)]*\\)\\{[^\\n]*\\}').exec(page);
  if (!m) throw new Error(name + ' がありません');
  return m[0];
};

describe('4ページの1つ戻る（undoPush・undoLast）', () => {
  it.each(PAGES)('%s：評価を取り消すと記録・出す順が前に戻り、そのカードの答えの面に戻る。デッキか出し方を変えたら戻れない', (p) => {
    const page = read(p + '/index.html');
    const src = ['undoPush', 'canUndo', 'undoLast'].map((n) => fnSrc(page, n)).join('\n');
    const prev = { ef: 2.5, iv: 3, reps: 2, due: 100, last: 50 };
    const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const env = {
      CC, SRS: { a: { ...prev } } as Record<string, R>, UNDONE: {} as CC.Undone, ST: { saveUndone: () => {} }, UNDO: [] as unknown[],
      deckKey: 'd1', mode: 'due', queue: ['a', 'b', 'c'], qpos: 0, allPos: 0, msCard: null as null | object,
      sk: (c: { id: string }) => c.id, senseKey: (c: { id: string }, i: number) => c.id + '~s' + i, markOf: () => '',
      deck: () => ({ cards }), flips: 0, saved: 0,
    };
    // ページの中の変数（queue など）を外から見られるように、処理を1つの関数の中で動かす
    const run = new Function(
      'env',
      `let { CC, SRS, UNDONE, ST, UNDO, deckKey, mode, queue, qpos, allPos, msCard, sk, senseKey, markOf, deck } = env;
       const lsSet = () => {}, saveAll = () => { env.saved++; }, drawUndo = () => {}, render = () => {}, flip = () => { env.flips++; };
       const curCard = () => mode === "due" ? (cards => cards.find(c => c.id === queue[qpos]) || null)(deck().cards) : deck().cards[allPos];
       const setMark = () => {}, paintSense = () => {}, setCur = () => {};
       ${src}
       return {
         grade: (id, rec, again) => { const c = deck().cards.find(x => x.id === id); undoPush(c, null); SRS[id] = rec; if (again) queue.splice(qpos + 2, 0, id); qpos++; },
         undo: () => undoLast(), can: () => canUndo(),
         set: (k, v) => { if (k === "mode") mode = v; if (k === "deckKey") deckKey = v; },
         get: () => ({ queue: queue.slice(), qpos, cur: curCard() && curCard().id }),
       };`,
    )(env);
    expect(run.can()).toBe(false);
    // a（前の記録あり）を定着済みに → b（はじめて）をできなかった（あとでもう一度出る）
    run.grade('a', { ...prev, iv: 7, due: 700, last: 90, fx: 1 });
    run.grade('b', { iv: 0, due: 91, last: 91 }, true);
    expect(run.get()).toEqual({ queue: ['a', 'b', 'c', 'b'], qpos: 2, cur: 'c' });
    expect(run.can()).toBe(true);
    run.undo();
    expect(run.get()).toEqual({ queue: ['a', 'b', 'c'], qpos: 1, cur: 'b' });
    expect(env.SRS.b).toBeUndefined();
    expect(env.UNDONE).toEqual({ b: 91 });
    expect(env.flips).toBe(1);   // 答えの面に戻る
    run.undo();
    expect(run.get()).toEqual({ queue: ['a', 'b', 'c'], qpos: 0, cur: 'a' });
    expect(env.SRS.a).toEqual(prev);
    expect(env.UNDONE).toEqual({ a: 90, b: 91 });
    expect(run.can()).toBe(false);
    // 出し方を変えたら戻れない（戻るものも捨てる）
    run.grade('a', { ...prev, last: 95 });
    run.set('mode', 'all');
    expect(run.can()).toBe(false);
    run.undo();
    run.set('mode', 'due');
    expect(run.can()).toBe(false);
    expect(env.SRS.a.last).toBe(95);
  });

  it.each(PAGES)('%s：評価する3か所（評価ボタン・定着済みにする・記録して次へ）で、記録を変える前に写す', (p) => {
    const page = read(p + '/index.html');
    expect(page).toContain('  const g = +b.dataset.g, c = curCard(); if (!c) return;\n  undoPush(c, null);\n');
    expect(page).toContain('  const k = sk(c), prev = SRS[k];\n  undoPush(c, null);\n  SRS[k] = fixRec(c, prev, Date.now());');
    expect(fnSrc(page, 'submitSenses')).toMatch(/\n {2}undoPush\(c, ms\);\n {2}const now = Date\.now\(\), (prev = SRS\[c\.id\]|ck = sk\(c\), prev = SRS\[ck\]);/);   // 英語は、やり直す英熟語（id~r1）があるので sk(c)
  });

  it.each(PAGES)('%s：ボタンは問題の面と終わった画面だけ。Backspace も同じところで1つ戻る', (p) => {
    const page = read(p + '/index.html');
    expect(page).toContain('<button type="button" class="undo" id="undo" hidden>');
    expect(page).toContain('1つ戻る<kbd class="kb">Backspace</kbd></button>');
    expect(page).toContain('function drawUndo(){ document.getElementById("undo").hidden = flipped || mode === "list" || !canUndo(); }');
    expect(page).toContain('flipped = false; grade.hidden = true; drawUndo();');
    expect(page).toContain('  flipped = !flipped; a.hidden = !flipped; grade.hidden = !flipped; drawUndo();');
    expect(page).toContain('    if (grade.hidden) { if (!canUndo()) return; e.preventDefault(); if (!e.repeat) undoLast(); return; }');
  });
});

describe('4ページの同期：取り消した記録に負けない', () => {
  it.each(PAGES)('%s：アカウントの記録は takeRemote で取り込む。消した記録が残っている文書も送り直す', (p) => {
    const page = read(p + '/index.html');
    expect(page).toContain('for (const k in remote) { if (CC.takeRemote(SRS[k], remote[k], UNDONE[k])) { SRS[k] = remote[k]; changed = true; } }');
    // 送ったあとは、書いた文書の中身（取り込んだあとの記録）をそのまま「送ってある記録」とする
    expect(page).toContain('        for (const k in cards) sent[k] = canon(cards[k]);\n        return {cards, updated: Date.now()};\n      });\n      synced[i] = sent;');
    // dirtyShards：この端末で消した記録（はじめてのカードを取り消した）がアカウントの文書に残っていれば、その文書も書き直す
    const src = fnSrc(page, 'dirtyShards');
    const dirty = new Function('SRS', 'synced', 'NSH', 'shardOf', 'canon', src + '\nreturn [...dirtyShards()];');
    const shardOf = (k: string) => (k === 'a' ? 0 : 1);
    const synced = [{ a: CC.canon({ last: 1 }) }, { b: CC.canon({ last: 2 }) }];
    expect(dirty({ a: { last: 1 }, b: { last: 2 } }, synced, 2, shardOf, CC.canon)).toEqual([]);
    expect(dirty({ a: { last: 1 } }, synced, 2, shardOf, CC.canon)).toEqual([1]);
    expect(dirty({ a: { last: 1 }, b: { last: 3 } }, synced, 2, shardOf, CC.canon)).toEqual([1]);
  });

  it.each(PAGES)('%s：取り消しの覚えは端末に置き（〇〇-cards-undone）、開いたときに要らないものを消す', (p) => {
    const page = read(p + '/index.html');
    expect(page).toContain('ST = CA.store("' + p + '-cards");');   // 名前（〇〇-cards-v1・〇〇-cards-undone）は tests/card-account.test.ts で確かめる
    expect(page).toContain('const {srs: SRS, undone: UNDONE} = ST.load();');
    expect(page).toContain('if (CC.pruneUndone(UNDONE, SRS, Date.now())) ST.saveUndone(UNDONE);');
    expect(fnSrc(page, 'undoLast')).toContain('{ ST.saveUndone(UNDONE); saveAll(); }');   // 覚えを先に書く（ほかのタブは saveAll の知らせで両方を読む）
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
