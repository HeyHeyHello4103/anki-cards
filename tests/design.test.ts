import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 見た目の決まり（docs/DESIGN.md）。共通テスト過去問演習（kyotsu-kakomon）の tests/design.test.js も同じ値を確かめる
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const styleOf = (p: string) => (p.endsWith('.html') ? [...read(p).matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n') : read(p));
const FILES = [
  'src/styles.css',
  'src/kakoset/kakoset.css',
  'src/machigai/machigai.css',
  'src/today/today.css',
  'src/lib/zoom.css',
  'wabun/index.html',
  'chiri/index.html',
  'ichimon/index.html',
  'kobun330/index.html',
  'listen/index.html',
  'rashinban/index.html',
];
const SIZES = ['11', '12', '13', '14', '15', '16', '17', '19', '22', '26'];
const RADII = ['0', '1', '2', '3', '4', '7', '10', '14', '999'];

describe('見た目の決まり（両サイト共通）', () => {
  it.each(FILES)('%s：文字の大きさは決まりの段だけ', (f) => {
    const css = styleOf(f);
    const sizes = [
      ...[...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => m[1]),
      ...[...css.matchAll(/\bfont:\s*(?:[a-z0-9]+\s+)*?([\d.]+)px/g)].map((m) => m[1]),
    ];
    expect(sizes.filter((v) => !SIZES.includes(v))).toEqual([]);
  });

  it.each(FILES)('%s：角丸は決まりの段だけ', (f) => {
    const vals = [...styleOf(f).matchAll(/border-radius:\s*([^;}\n]+)/g)].flatMap((m) =>
      m[1].split(/\s+/).flatMap((t) => (/^[\d.]+px$/.test(t) ? [t.slice(0, -2)] : [])),
    );
    expect(vals.filter((v) => !RADII.includes(v))).toEqual([]);
  });

  it.each(FILES)('%s：基調の青は1色、ウェブフォントは読み込まない', (f) => {
    const s = f.endsWith('.html') ? read(f) : styleOf(f);
    // 以前の青（#2A56A6・#2D5BA8・#82A9F2）を基調色に使っていない（羅針盤の科目の色・ペンの色は別）
    expect(s).not.toMatch(/--(accent|deep):\s*#(2a56a6|2d5ba8|82a9f2)/i);
    expect(s).not.toMatch(/fonts\.googleapis/);
  });

  // 画面の部品（.tsx・.ts）の中に直接書いた大きさも決まりの段だけ（2026-12-17。前は CSS だけ見ていて、管理の 18px・羅針盤の 15.5px が漏れていた）
  it('src の .tsx・.ts の中の文字の大きさも決まりの段だけ', () => {
    const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?)$/.test(f));
    const bad = files.flatMap((f) => {
      const t = read('src/' + f);
      const vals = [
        ...[...t.matchAll(/fontSize:\s*['"]?([\d.]+)(?:px)?['"]?/g)].map((m) => m[1]),
        ...[...t.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => m[1]),
      ];
      return vals.filter((v) => !SIZES.includes(v)).map((v) => `${f}: ${v}`);
    });
    expect(bad).toEqual([]);
  });

  it('基調の青は #2A78D6（ダーク #3987E5）', () => {
    const css = read('src/styles.css').toLowerCase();
    expect(css).toContain('--accent: #2a78d6');
    expect(css).toContain('--accent: #3987e5');
  });
});
