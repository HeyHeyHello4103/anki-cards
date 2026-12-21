import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 答えの面のキー操作。Backspace＝1つ戻る・Enter＝1つ進む。
// 和文英訳・地理・古文単語330で同じ動きにする（docs/WABUN.md・CHIRI.md・KOBUN330.md）
const PAGES = ['wabun/index.html', 'chiri/index.html', 'kobun330/index.html', 'ichimon/index.html'];
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const INPUT_GUARD = 'if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;';

describe('Backspace・Enter のキー操作（3つのページで同じ）', () => {
  it.each(PAGES)('%s：Backspace・Delete で1つ戻る（意味ごとの○×では S と同じ、答えが1つなら答えを隠す）', (p) => {
    const s = read(p);
    expect(s).toContain('if (e.key === "Backspace" || e.key === "Delete") {');
    expect(s).toContain(
      '    if (grade.hidden || mode === "list") return;\n    e.preventDefault();\n    if (!e.repeat) { if (msCard) backSense(); else flip(); }',
    );
    expect(s).toContain('else if (k === "s") backSense();');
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

  it.each(PAGES)('%s：案内はおもなキーだけ（4ページ同じ文。2026-12-21 点検で短くした）', (p) => {
    const s = read(p);
    expect(s).toContain('"上から順に、わかったらD・出てこなかったらA（Sで戻る・2回クリックでも×）。全部つけたらEnterで次へ"');
    expect(s).not.toContain('SかBackspaceで1つ戻る');
    expect(s).toContain('クリックかW・Enterキーで答えを表示');
    expect(s).toContain('ボタンかA・S・Dキーで評価（Enterでも「できた」');
    expect(s).toContain('<kbd class="kb">D・Enter</kbd>');
    expect(s).toContain('<kbd class="kb">D・→・Enter</kbd>');
    expect(s).not.toContain('クリックかWキーで');
  });

  it('1つ前に戻る処理（backSense）と1つ進む処理（goNext）は3つのページで同じ', () => {
    for (const name of ['backSense', 'goNext']) {
      const re = new RegExp('function ' + name + '\\(\\)\\{[\\s\\S]*?\\n\\}');
      const fns = PAGES.map((p) => re.exec(read(p))?.[0]);
      for (const f of fns) expect(f).toBeTruthy();
      expect(new Set(fns).size).toBe(1);
    }
  });
});

// goNext を取り出して、意味ごとの○×で付けた印を変えずに進むことを確かめる
describe('goNext（1つ進む）の動き', () => {
  const src = /function goNext\(\)\{[\s\S]*?\n\}/.exec(read('wabun/index.html'))![0];
  const make = (env: Record<string, unknown>) =>
    new Function(...Object.keys(env), src + '\nreturn goNext;')(...Object.values(env)) as () => void;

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

  it('意味ごとの○×：×はそのまま、まだの意味は✓にして次へ。いちばん下のあとは記録して次へ', () => {
    const ms = { ss: ['a', 'b', 'c'], open: [true, false, true], x: new Set([0]), ok: new Set<number>(), cur: 0, done: false };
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
    go(); // 2（まだ）→ ✓にして「記録して次へ」の位置へ
    expect(ms.ok.has(2)).toBe(true);
    go(); // 記録して次へ
    expect(curs).toEqual([2, 3]);
    expect(submitted).toBe(1);
  });
});
