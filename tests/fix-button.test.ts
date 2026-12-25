import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 全カードのF（定着済みにする）・答えが2つ以上のカードの次の復習・タップの順（✓→×）。2026-12-13、本人の希望
const PAGES = ['wabun/index.html', 'kobun330/index.html', 'chiri/index.html', 'ichimon/index.html'];
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const DAY = 86400000;
const { startOfDay } = CC;   // 学習日の始まり（朝4時。2026-12-25 から）

describe('F（定着済みにする）を全カードのページに', () => {
  it.each(PAGES)('%s：Fボタン・Fキー・答えが2つ以上のカードでもFが効く', (p) => {
    const s = read(p);
    expect(s).toContain('<button id="gfix" class="gf"><span>定着済みにする</span><kbd class="kb">F</kbd></button>');
    expect(s).toContain('document.getElementById("gfix").onclick = fixCard;');
    expect(s).toContain('KeyF: "f"');
    expect(s).toContain('if (k === "f") { fixCard(); return; }');
    expect(s).toContain('if (msCard) { if (!msCard.done) submitSenses(true); return; }');
    expect(s).toMatch(/function submitSenses\(fix\)\{/);
    // F で定着済みにするのは✓の意味だけ（×・△はそれぞれの間隔）
    expect(s).toContain('(fix === true && !x && m !== "h") ? fixRec(c, ms.recs[i], now) : gradeRec(c, ms.recs[i], x ? 0 : (m === "h" ? 1 : 2), now)');
  });

  const fixFns = (p: string, env: Record<string, unknown>) => {
    const s = read(p);
    const pick = (re: RegExp) => re.exec(s)![0];
    const code = [pick(/const FIX_WINDOWS = .*;/), pick(/function fixDue\(id, now\)\{[\s\S]*?\n\}/), pick(/function fixRec\(c, prev, now\)\{[\s\S]*?\n\}/)].join('\n');
    env = { CC, ...env };
    return new Function(...Object.keys(env), code + '\nreturn { fixDue, fixRec };')(...Object.values(env)) as {
      fixDue: (id: string, now: number) => number;
      fixRec: (c: { id: string }, prev: object | null, now: number) => { due: number; iv: number; fx: number };
    };
  };
  const NOW = new Date(2026, 11, 13, 10, 0).getTime();

  const inWindow = (t: number, y: number, m: number, from: number, to: number) => {
    const d = new Date(t);
    expect(d.getFullYear()).toBe(y);
    expect(d.getMonth()).toBe(m);
    expect(d.getDate()).toBeGreaterThanOrEqual(from);
    expect(d.getDate()).toBeLessThanOrEqual(to);
    expect(d.getHours()).toBe(4);   // 学習日の始まり（朝4時）
  };

  it('古文・漢文：忘れたことのないカードの確認は共通テストの前の 1/4〜1/13（2026-12-25 から。1/4 からあとに押したら 2/1〜2/20）', () => {
    const { fixRec } = fixFns('kobun330/index.html', { startOfDay, DAY, solidIv: () => 7, spreadRec: (c: object, r: object) => r });
    for (let i = 0; i < 40; i++) {
      const r = fixRec({ id: 'k330-' + i }, null, NOW);
      inWindow(r.due, 2027, 0, 4, 13);
      expect(r.fx).toBe(1);
      // 1/4 の朝4時からあとに押したら、二次試験の前の 2/1〜2/20
      inWindow(fixRec({ id: 'k330-' + i }, null, new Date(2027, 0, 4, 4, 0).getTime()).due, 2027, 1, 1, 20);
      // 1/4 の夜0時〜4時はまだ 1/3（学習日）なので、1/4〜1/13
      inWindow(fixRec({ id: 'k330-' + i }, null, new Date(2027, 0, 4, 2, 0).getTime()).due, 2027, 0, 4, 13);
      // 2/1 からあとに押したら、次の年の 1/4〜1/13
      inWindow(fixRec({ id: 'k330-' + i }, null, new Date(2027, 1, 5, 10, 0).getTime()).due, 2028, 0, 4, 13);
    }
    // 忘れたことがあるカードは20日後（この前後の空いている日に置くのは spreadRec。tests/spread-all.test.ts）
    const r = fixRec({ id: 'k330-1' }, { lapses: 1, ef: 2.3, reps: 3 }, NOW);
    expect(r.due).toBe(startOfDay(NOW) + 20 * DAY);
  });

  it('英語：忘れたことのないカードの確認は 2/1〜2/20', () => {
    const { fixRec } = fixFns('wabun/index.html', { startOfDay, DAY, solidIv: () => 21, spreadRec: (c: object, r: object) => r });
    for (let i = 0; i < 40; i++) inWindow(fixRec({ id: 'w-' + i }, null, NOW).due, 2027, 1, 1, 20);
  });

  it('地理：共通テスト（1/16）の前の 1/4〜1/13 に確認', () => {
    const { fixRec } = fixFns('chiri/index.html', { startOfDay, DAY, SOLID_IV: 7, spreadRec: (c: object, r: object) => r });
    for (let i = 0; i < 40; i++) {
      inWindow(fixRec({ id: 'c-' + i }, null, NOW).due, 2027, 0, 4, 13);
    }
  });
});

describe('答えが2つ以上のカード', () => {
  it.each(PAGES)('%s：タップは評価前→✓→×→△→✓の順（△は2026-12-21 から）', (p) => {
    const page = read(p);
    const src = /function toggleSense\(i\)\{[\s\S]*?\n\}/.exec(page)![0];
    const helpers = /const markOf = [^\n]*\nfunction setMark\([^\n]*\n/.exec(page)![0];
    const ms = { done: false, open: [true, true], x: new Set<number>(), h: new Set<number>(), ok: new Set<number>() };
    const toggle = new Function('msCard', 'paintSense', 'setCur', helpers + src + '\nreturn toggleSense;')(ms, () => {}, () => {}) as (i: number) => void;
    const mark = () => (ms.ok.has(0) ? 'ok' : '') + (ms.x.has(0) ? 'x' : '') + (ms.h.has(0) ? 'h' : '');
    toggle(0);
    expect(mark()).toBe('ok');
    toggle(0);
    expect(mark()).toBe('x');
    toggle(0);
    expect(mark()).toBe('h');
    toggle(0);
    expect(mark()).toBe('ok');
    expect(ms.ok.has(1) || ms.x.has(1) || ms.h.has(1)).toBe(false);
  });

  it.each(PAGES)('%s：意味（答え）ごとに次の復習を出し、○×を変えると書きかえる', (p) => {
    const s = read(p);
    expect(s).toContain('<span class="sd nx">\' + ms.nx[i][0] + \'</span>');
    expect(s).toContain('nx.textContent = msCard.nx[i][st === "x" ? 1 : (st === "h" ? 2 : 0)]');
    // ✓・×・△（△は答えが1つのカードの「あやしい」＝評価1 と同じ間隔）
    expect(s).toMatch(/const nx = recs\.map\(\(r, i\) => open\[i\] \? \[fmtIv\(gradeRec\([^)]*2, now\)\.iv\), fmtIv\(gradeRec\([^)]*0, now\)\.iv\), fmtIv\(gradeRec\([^)]*1, now\)\.iv\)\] : null\);/);
  });
});
