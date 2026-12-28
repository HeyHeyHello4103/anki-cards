import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewLoad, viewSave } from '../src/lib/cardCore';

// 開き直しても続きから（2026-12-25）。画面に戻ったときの新しい版の読み込み直し（src/lib/pageVersion.ts）などで、
// いつも最初のデッキの今日の復習に戻り、×で待っているカードも抜けていた（古文単語で「残り100くらいあったのに終わった」）。
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'];
const read = (p: string) => readFileSync(new URL('../' + p + '/index.html', import.meta.url), 'utf8');

function fakeSession() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    map: m,
  };
}

describe('viewSave・viewLoad（このタブの中だけ覚える画面）', () => {
  let ss: ReturnType<typeof fakeSession>;
  beforeEach(() => {
    ss = fakeSession();
    vi.stubGlobal('sessionStorage', ss);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('同じ学習日のうちは戻す', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 25, 12, 26));
    viewSave('kobun330-cards-view', { deckKey: 'k330ex', mode: 'due', allPos: 0, f: { SEC: { k330ex: ['第1章', '第2章'] }, STA: {} } });
    vi.setSystemTime(new Date(2026, 11, 26, 3, 59));
    expect(viewLoad('kobun330-cards-view')).toMatchObject({ deckKey: 'k330ex', mode: 'due', f: { SEC: { k330ex: ['第1章', '第2章'] } } });
  });

  it('学習日が変わったら（朝4時を過ぎたら）戻さない', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 25, 23, 0));
    viewSave('kobun330-cards-view', { deckKey: 'k330ex', mode: 'all', allPos: 5 });
    vi.setSystemTime(new Date(2026, 11, 26, 4, 0));
    expect(viewLoad('kobun330-cards-view')).toBeNull();
  });

  it('覚えていない・壊れている・使えないときは null（ページはふだんどおり開く）', () => {
    expect(viewLoad('chiri-cards-view')).toBeNull();
    ss.setItem('chiri-cards-view', '{こわれた');
    expect(viewLoad('chiri-cards-view')).toBeNull();
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => viewSave('chiri-cards-view', { deckKey: 'x' })).not.toThrow();
    expect(viewLoad('chiri-cards-view')).toBeNull();
  });

  it('学習の記録（localStorage）には書かない', () => {
    const ls = fakeSession();
    vi.stubGlobal('localStorage', ls);
    viewSave('wabun-cards-view', { deckKey: 'tp', mode: 'due', allPos: 0 });
    expect(ls.map.size).toBe(0);
    expect([...ss.map.keys()]).toEqual(['wabun-cards-view']);
  });
});

describe('4ページとも開き直しても続きから', () => {
  it.each(PAGES)('%s：画面を描くたびに覚え、デッキを読み込んだところで戻す', (p) => {
    const s = read(p);
    expect(s).toMatch(/function render\(\)\{\n {2}viewKeep\(\);/);
    expect(s).toContain('if (!viewBack()) { buildQueue(); render(); }');
    // 今日の復習を作り直しても、×で待っているカードを最後に足す
    expect(s).toMatch(/function buildQueue\(\)\{[^\n]*dueIds\(deckKey\)\.concat\(relearnIds\(deckKey\)\)/);
  });

  it('戻す絞り込みはページの絞り込みと同じ（デッキごとの区分・定着度など）', () => {
    const f: Record<string, string> = {
      wabun: '{SEC, IMP, SRC, STA}',
      kobun330: '{SEC, STA}',
      chiri: '{SEC, STA, IMPS}',
      ichimon: '{SEC, STA, IMPS}',
    };
    for (const p of PAGES) expect(read(p), p).toContain('const VIEW_F = ' + f[p] + ';');
  });

  it('和文英訳：覚えていたデッキを隠していたら（HIDDEN_DECKS）、戻す前に忘れる', () => {
    const s = read('wabun');
    const drop = s.indexOf('if (viewWait && HIDDEN_DECKS.has(viewWait.deckKey)) viewWait = null;');
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(s.indexOf('if (!viewBack()) { buildQueue(); render(); }'));
  });

  it('あとから読み込むデッキ（英熟語・英単語・古文単語330と漢文）でも戻す', () => {
    expect(read('wabun').match(/ {2}if \(viewBack\(\)\) return;/g)).toHaveLength(2);
    expect(read('kobun330').match(/ {2}if \(viewBack\(\)\) return;/g)).toHaveLength(1);
  });
});
