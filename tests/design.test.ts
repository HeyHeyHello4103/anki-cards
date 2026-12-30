import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 見た目の決まり（docs/DESIGN.md）。共通テスト過去問演習（kyotsu-kakomon）の tests/design.test.js も同じ値を確かめる
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// HTML は <style> の中（<style id="site-colors"> のような属性つきも）。CSS・TS（画面の部品の中の CSS）はファイル全体
const styleOf = (p: string) => (p.endsWith('.html') ? [...read(p).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n') : read(p));
const FILES = [
  'src/lib/parts.css',
  'src/styles.css',
  'src/kakoset/kakoset.css',
  'src/machigai/machigai.css',
  'src/today/today.css',
  'src/lib/zoom.css',
  'src/lib/cardLimits.css',
  'src/rashinban/run.ts',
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

// 色の値（docs/DESIGN.md の色の表）。暗記カードのページ・東大リスニング・受験の羅針盤は名前が違うが、値は同じ（2026-12-25 コードの点検の8）
const COLORS: Record<string, [string, string]> = {
  bg: ['#f6f5f2', '#121211'], surface: ['#fcfcfb', '#1a1a19'], surface2: ['#f0efec', '#232321'], line: ['#e4e3df', '#2f2f2c'],
  ink: ['#1c1b19', '#ece9e3'], ink2: ['#52514e', '#c3c2b7'], ink3: ['#75746f', '#9a998f'], accent: ['#2a78d6', '#3987e5'],
  accentBg: ['#e6f0fc', '#15283f'], good: ['#2c7a4b', '#6fcf97'], bad: ['#c0392b', '#ef6b6b'], hard: ['#a8620a', '#e3a43a'], mark: ['#8a4b2a', '#d79a72'],
};
const CARD_NAMES = { bg: '--bg', surface: '--surface', surface2: '--surface2', line: '--line', ink: '--ink', ink2: '--ink2', ink3: '--ink3', accent: '--accent', accentBg: '--accent-bg', good: '--good', bad: '--bad', hard: '--hard', mark: '--mark' };
const NAMES: Record<string, Partial<Record<keyof typeof COLORS, string>>> = {
  'wabun/index.html': CARD_NAMES,
  'kobun330/index.html': CARD_NAMES,
  'chiri/index.html': CARD_NAMES,
  'ichimon/index.html': CARD_NAMES,
  'listen/index.html': { bg: '--bg', surface: '--card', surface2: '--seg', line: '--line', ink: '--ink', ink2: '--ink2', ink3: '--mute', accent: '--deep', accentBg: '--soft', bad: '--red' },
  'rashinban/index.html': { bg: '--bg', surface: '--surface', surface2: '--seg', line: '--line', ink: '--ink', ink3: '--muted', accent: '--accent', accentBg: '--accent-bg', mark: '--needle' },
};
/** ページの CSS の :root（ライト）と :root[data-theme="dark"]（ダーク）の変数。あとに書いたものが勝つ */
function rootVars(f: string): [Record<string, string>, Record<string, string>] {
  const css = styleOf(f).replace(/\/\*[\s\S]*?\*\//g, '');
  const light: Record<string, string> = {}, dark: Record<string, string> = {};
  for (const m of css.matchAll(/:root(\[data-theme="?(dark|light)"?\])?\s*\{([^{}]*)\}/g)) {
    if (m[2] === 'light') continue;
    const to = m[2] === 'dark' ? dark : light;
    for (const d of m[3].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) to[d[1]] = d[2].trim().toLowerCase();
  }
  return [light, dark];
}

describe('色は両サイト共通の値（docs/DESIGN.md の色の表）', () => {
  it.each(Object.keys(NAMES))('%s', (f) => {
    const [light, dark] = rootVars(f);
    for (const [role, name] of Object.entries(NAMES[f])) {
      expect(light[name!], f + ' ' + name + '（ライト）').toBe(COLORS[role][0]);
      expect(dark[name!], f + ' ' + name + '（ダーク）').toBe(COLORS[role][1]);
    }
  });

  it('「端末に合わせる」は、どのページもスクリプトで決めて data-theme に書く（暗い色は1か所）', () => {
    for (const f of Object.keys(NAMES)) {
      const s = read(f);
      expect(s, f).toContain("r.setAttribute('data-theme', m);");
      expect(s, f).not.toContain("removeAttribute('data-theme')");
      expect(styleOf(f), f).not.toMatch(/prefers-color-scheme/);
    }
  });
});
