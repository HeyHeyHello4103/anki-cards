import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 意味（答え）が2つ以上のカードで、答えの面で1つずつ○×をつけるときのキー操作。
// 和文英訳（鉄壁の英和）・地理・古文単語330で同じ動きにする（docs/WABUN.md・CHIRI.md・KOBUN330.md）
const PAGES = ['wabun/index.html', 'chiri/index.html', 'kobun330/index.html'];
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

describe('意味ごとの○×のキー操作（3つのページで同じ）', () => {
  it.each(PAGES)('%s：Backspace・Delete で S と同じく1つ前に戻る', (p) => {
    const s = read(p);
    expect(s).toContain('if (e.key === "Backspace" || e.key === "Delete") {');
    expect(s).toContain('    if (grade.hidden || !msCard || mode === "list") return;\n    e.preventDefault();\n    if (!e.repeat) backSense();');
    expect(s).toContain('else if (k === "s") backSense();');
    // 入力欄（検索など）の Backspace は横取りしない：入力欄の判定より後に置く
    const guard = s.indexOf('if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;');
    expect(guard).toBeGreaterThan(0);
    expect(s.indexOf('if (e.key === "Backspace" || e.key === "Delete")')).toBeGreaterThan(guard);
  });

  it.each(PAGES)('%s：案内に「SかBackspaceで1つ戻る」と出す', (p) => {
    const s = read(p);
    expect(s).toContain('（SかBackspaceで1つ戻る）');
    expect(s).not.toContain('（Sで1つ戻る）');
  });

  it('1つ前に戻る処理（backSense）は3つのページで同じ', () => {
    const fns = PAGES.map((p) => /function backSense\(\)\{[\s\S]*?\n\}/.exec(read(p))?.[0]);
    for (const f of fns) expect(f).toBeTruthy();
    expect(new Set(fns).size).toBe(1);
  });
});
