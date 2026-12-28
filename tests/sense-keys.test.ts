import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 答えの面のキー操作。Backspace＝1つ戻る・Enter＝1つ進む。
// 和文英訳・地理・古文単語330で同じ動きにする（docs/WABUN.md・CHIRI.md・KOBUN330.md）
const PAGES = ['wabun/index.html', 'chiri/index.html', 'kobun330/index.html', 'ichimon/index.html'];
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const INPUT_GUARD = 'if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;';

describe('Backspace・Enter・S のキー操作（4つのページで同じ）', () => {
  it.each(PAGES)('%s：Backspace・Delete で1つ戻る（意味ごとの○×では S と同じ、答えが1つなら答えを隠す）', (p) => {
    const s = read(p);
    expect(s).toContain('if (e.key === "Backspace" || e.key === "Delete") {');
    expect(s).toContain(
      '    if (mode === "list") return;\n' +
        '    if (grade.hidden) { if (!canUndo()) return; e.preventDefault(); if (!e.repeat) undoLast(); return; }   // 問題の面・終わった画面では、前のカードの評価を取り消して戻る（1つ戻る。2026-12-25）\n' +
        '    e.preventDefault();\n    if (!e.repeat) { if (msCard) backSense(); else flip(); }',
    );
    // S は△（あやしい）。1つ戻るのは Backspace・Delete だけ（2026-12-21 本人の希望）
    expect(s).toContain('if (k === "d") judgeSense("ok"); else if (k === "s") judgeSense("h"); else if (k === "a") judgeSense("x");');
    expect(s).not.toContain('k === "s") backSense()');
    // 入力欄（検索など）の Backspace は横取りしない：入力欄の判定より後に置く
    const guard = s.indexOf(INPUT_GUARD);
    expect(guard).toBeGreaterThan(0);
    expect(s.indexOf('if (e.key === "Backspace" || e.key === "Delete")')).toBeGreaterThan(guard);
  });

  it.each(PAGES)('%s：Enter で1つ進む（入力欄・一覧・リンク・記録の書き出し・取り込みの欄では効かない）', (p) => {
    const s = read(p);
    expect(s).toContain(
      '  if (e.key === "Enter") {\n    if (mode === "list" || !cardEl.querySelector(".fcans") || (t && t.closest && t.closest("a, #expBox, #recInBox"))) return;\n    e.preventDefault();\n    if (!e.repeat) goNext();',
    );
    const guard = s.indexOf(INPUT_GUARD);
    expect(s.indexOf('if (e.key === "Enter") {')).toBeGreaterThan(guard);
    // カードにフォーカスがあるときの Enter は、めくり直し（答えを隠す）ではなく goNext に任せる
    expect(s).toContain('cardEl.onkeydown = e => {\n  if (e.key !== " ") return;');
    expect(s).not.toContain('if (e.key !== " " && e.key !== "Enter") return;');
  });

  it.each(PAGES)('%s：案内は答えが2つ以上のカードの答えの面だけ（4ページ同じ文。2026-12-21 点検で短くした）', (p) => {
    const s = read(p);
    expect(s).toContain('"上から順に、わかったらD・あやしいならS・出てこなかったらA（Backspaceで戻る）。全部つけたらEnterで次へ"');
    expect(s).toContain('"タップで✓→×→△と変わります。つけたら下で記録"');
    expect(s).not.toContain('SかBackspaceで1つ戻る');
    // ふつうのカードの「答えを表示」「評価」の案内は出さない（一度使えばわかる。評価ボタンにキーも書いてある）
    expect(s).not.toContain('Enterキーで答えを表示');
    expect(s).not.toContain('タップして答えを表示');
    expect(s).not.toContain('ボタンかA・S・Dキーで評価');
    expect(s).toContain('.fchint:empty{display:none}');
    expect(s).toContain('<kbd class="kb">D・Enter</kbd>');
    expect(s).toContain('<kbd class="kb">D・→・Enter</kbd>');
    expect(s).not.toContain('クリックかWキーで');
  });

  it('1つ前に戻る処理（backSense）・1つ進む処理（goNext）・印を付ける処理は4つのページで同じ', () => {
    for (const name of ['backSense', 'goNext', 'judgeSense', 'toggleSense', 'paintSense', 'setMark']) {
      const re = new RegExp('function ' + name + '\\([^)]*\\)\\{[\\s\\S]*?\\n\\}');
      const fns = PAGES.map((p) => re.exec(read(p))?.[0]);
      for (const f of fns) expect(f).toBeTruthy();
      expect(new Set(fns).size).toBe(1);
    }
  });
});

// goNext を取り出して、意味ごとの○×で付けた印を変えずに進むことを確かめる
describe('goNext（1つ進む）の動き', () => {
  const page = read('wabun/index.html');
  const src = /function goNext\(\)\{[\s\S]*?\n\}/.exec(page)![0];
  const markSrc = /const markOf = [^\n]*\n/.exec(page)![0];
  const make = (env: Record<string, unknown>) =>
    new Function(...Object.keys(env), markSrc + src + '\nreturn goNext;')(...Object.values(env)) as () => void;

  it('答えを隠しているときは答えを出す', () => {
    let flipped = 0;
    const go = make({ grade: { hidden: true }, msCard: null, flip: () => flipped++, submitSenses: () => {}, paintSense: () => {}, setCur: () => {} });
    go();
    expect(flipped).toBe(1);
  });

  it('答えが1つのカードでは「できた」を押す', () => {
    const clicked: number[] = [];
    const btns = [0, 1, 2].map((g) => ({ click: () => clicked.push(g) }));
    const go = make({ grade: { hidden: false, querySelectorAll: () => btns }, msCard: null, flip: () => {}, submitSenses: () => {}, paintSense: () => {}, setCur: () => {} });
    go();
    expect(clicked).toEqual([2]);
  });

  it('意味ごとの○×：×・△はそのまま、まだの意味は✓にして次へ。いちばん下のあとは記録して次へ', () => {
    const ms = { ss: ['a', 'b', 'c', 'd'], open: [true, false, true, true], x: new Set([0]), h: new Set([2]), ok: new Set<number>(), cur: 0, done: false };
    const curs: number[] = [];
    let submitted = 0;
    const go = make({
      grade: { hidden: false },
      msCard: ms,
      flip: () => {},
      submitSenses: () => submitted++,
      paintSense: () => {},
      setCur: (i: number) => {
        ms.cur = i;
        curs.push(i);
      },
    });
    go(); // 0（×）→ 2（1はまだ復習日ではないので飛ばす）
    expect([...ms.x]).toEqual([0]);
    expect(ms.ok.has(0)).toBe(false);
    go(); // 2（△）→ 3
    expect([...ms.h]).toEqual([2]);
    expect(ms.ok.has(2)).toBe(false);
    go(); // 3（まだ）→ ✓にして「記録して次へ」の位置へ
    expect(ms.ok.has(3)).toBe(true);
    go(); // 記録して次へ
    expect(curs).toEqual([2, 3, 4]);
    expect(submitted).toBe(1);
  });
});

// 意味ごとの△（あやしい）：答えが1つのカードの「あやしい」（評価1）と同じ間隔にする（本人の希望・2026-12-21）
describe('意味ごとの△の記録', () => {
  it.each(PAGES)('%s：△は評価1、×は評価0、✓は評価2。カードのまとめは一部△で「あやしい」、△だけでは早めに出し直さない', (p) => {
    const page = read(p);
    const src = /function submitSenses\(fix\)\{[\s\S]*?\n\}/.exec(page)![0];
    const markSrc = /const markOf = [^\n]*\n/.exec(page)![0];
    const run = (marks: Record<number, 'ok' | 'h' | 'x'>) => {
      const c = { id: 'c1' };
      const ms = { c, ss: ['a', 'b', 'c'], open: [true, true, true], recs: [null, null, null], ok: new Set<number>(), h: new Set<number>(), x: new Set<number>(), cur: 3, done: false };
      for (const [i, m] of Object.entries(marks)) ms[m].add(+i);
      const SRS: Record<string, { due: number; iv: number; ef: number; reps: number; g?: number; fg?: number }> = {};
      const graded: number[] = [];
      const queue = ['c1', 'c2', 'c3'];
      const env = {
        msCard: ms, curCard: () => c, SRS, sk: (cc: { id: string }) => cc.id, senseKey: (cc: { id: string }, i: number) => cc.id + '~s' + i,
        fixRec: () => ({ due: 9, iv: 9, ef: 2.5, reps: 9 }),
        gradeRec: (_c: unknown, _r: unknown, g: number) => { graded.push(g); return { due: 100 + g, iv: 1 + g, ef: 2.5, reps: 1 }; },
        solidIv: () => 7, SOLID_IV: 7, saveAll: () => {}, mode: 'due', queue, qpos: 0, deck: () => ({ cards: [] }), allPos: 0, render: () => {}, undoPush: () => {},
      };
      new Function(...Object.keys(env), markSrc + src + '\nsubmitSenses();')(...Object.values(env));
      return { graded, card: SRS.c1, queue };
    };
    const a = run({ 0: 'ok', 1: 'h', 2: 'ok' });
    expect(a.graded).toEqual([2, 1, 2]);
    expect(a.card.g).toBe(1);
    expect(a.queue).toEqual(['c1', 'c2', 'c3']); // △だけなら10分後に出し直さない（答えが1つの「あやしい」と同じ）
    const b = run({ 0: 'x', 1: 'h', 2: 'ok' });
    expect(b.graded).toEqual([0, 1, 2]);
    expect(b.card.g).toBe(1);
    expect(b.queue.length).toBe(4); // ×があれば早めにもう一度
    const d = run({ 0: 'ok', 1: 'ok', 2: 'ok' });
    expect(d.card.g).toBe(2);
  });
});
