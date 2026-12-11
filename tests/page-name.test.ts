import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hrefOfPath, pageName } from '../src/lib/pageName';
import { PAGES } from '../src/pages/Portal';

// ホームで変えた入口の名前を、開いたページの名前にも出す（src/lib/pageName.ts・src/lib/pageNameApply.ts）
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

describe('開いたページの名前', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('別のページのパスから、ホームの入口と同じ href を作る', () => {
    expect(hrefOfPath('/anki-cards/wabun/')).toBe('./wabun/');
    expect(hrefOfPath('/anki-cards/kobun330/index.html')).toBe('./kobun330/');
    expect(hrefOfPath('/chiri/')).toBe('./chiri/');
    expect(hrefOfPath('/')).toBeNull();
  });

  it('ホームで付けた名前があればそれを、なければ元の名前を返す', () => {
    const store: Record<string, string> = {
      'anki-home-layout:u1': JSON.stringify({ order: [], names: { './wabun/': '英作文' }, at: 1 }),
    };
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: () => {}, removeItem: () => {} });
    expect(pageName('u1', './wabun/', '和文英訳 復習カード')).toBe('英作文');
    expect(pageName('u1', './chiri/', '地理 一問一答カード')).toBe('地理 一問一答カード');
    expect(pageName('u2', './wabun/', '和文英訳 復習カード')).toBe('和文英訳 復習カード');
    expect(pageName(null, './wabun/', '和文英訳 復習カード')).toBe('和文英訳 復習カード');
  });

  it('サイトの中の別のページは、どれも名前を合わせる script を読み、題名がホームの元の名前と同じ', () => {
    for (const p of PAGES.filter((x) => x.href.startsWith('./'))) {
      const html = read(p.href.slice(2) + 'index.html');
      expect(html, p.href).toContain('<script type="module" src="/src/lib/pageNameApply.ts"></script>');
      expect(/<h1>([^<]*)<\/h1>/.exec(html)?.[1], p.href).toBe(p.title);
    }
  });

  it('別のページで読むファイルは Firebase を読み込まない（各ページの bridge.ts の Firestore の準備と重なり、「読み込んでいます…」から進まなくなるため）', () => {
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = read(file);
      for (const m of src.matchAll(/(?:import|export)[^'"]*from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? m[2];
        expect(spec.startsWith('firebase'), `${file} が ${spec} を読み込んでいる`).toBe(false);
        if (spec.startsWith('.')) {
          const dir = file.slice(0, file.lastIndexOf('/') + 1);
          const parts = (dir + spec).split('/');
          const out: string[] = [];
          for (const x of parts) {
            if (x === '..') out.pop();
            else if (x !== '.') out.push(x);
          }
          walk(out.join('/') + '.ts');
        }
      }
    };
    walk('src/lib/pageNameApply.ts');
    expect(seen.has('src/lib/homeLayoutLocal.ts')).toBe(true);
  });
});
