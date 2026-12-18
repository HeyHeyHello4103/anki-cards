import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gradeOfKey, Rating } from '../src/lib/scheduler';

// 矢印キーも WASD と同じ（↑＝W・←＝A・↓＝S・→＝D。本人の希望・2026-12-17。docs/DESIGN.md）。
// 和文英訳・地理・古文単語330・共通テスト一問一答のカードのページと、本体のカード・まちがいカードで同じにする
const PAGES = ['wabun/index.html', 'chiri/index.html', 'kobun330/index.html', 'ichimon/index.html'];
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const HEAD = 'document.addEventListener("keydown", e => {\n  if (e.ctrlKey';
const parts = (s: string) => {
  const i = s.indexOf(HEAD);
  const j = s.indexOf('\n});', i);
  return {
    handler: s.slice(i + 'document.addEventListener("keydown", '.length, j + 2),
    arrowKey: /const ARROW_KEY = \{[^\n]*\};/.exec(s)?.[0] ?? '',
    acts: /function arrowActs\(k\)\{[\s\S]*?\n\}/.exec(s)?.[0] ?? '',
  };
};

describe('カードのページ：矢印キー', () => {
  it.each(PAGES)('%s：前からある矢印キーの処理（→＝次へなど）は残さず、WASD の処理にまとめる', (p) => {
    const s = read(p);
    expect(s).not.toContain('e.key === "ArrowRight"');
    expect(s).not.toContain('e.key === "ArrowLeft"');
    expect(s).toContain('const ARROW_KEY = { ArrowUp: "w", ArrowLeft: "a", ArrowDown: "s", ArrowRight: "d" };');
    expect(s).toContain('const k = { KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d", KeyF: "f" }[e.code] || arrow;');
    // 入力欄の判定より後、preventDefault より前で「何も起きないなら横取りしない」
    const h = parts(s).handler;
    const guard = h.indexOf('if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;');
    const acts = h.indexOf('if (arrow && !arrowActs(arrow)) return;');
    expect(guard).toBeGreaterThan(0);
    expect(acts).toBeGreaterThan(guard);
    expect(h.indexOf('e.preventDefault();\n  if (e.repeat) return;')).toBeGreaterThan(acts);
  });

  it.each(PAGES)('%s：キーの印に矢印を並べる', (p) => {
    const s = read(p);
    expect(s).toContain('<span>できなかった</span><small id="g0"></small><kbd class="kb">A・←</kbd>');
    expect(s).toContain('<span>あやしい</span><small id="g1"></small><kbd class="kb">S・↓</kbd>');
    expect(s).toContain('<span>できた</span><small id="g2"></small><kbd class="kb">D・→・Enter</kbd>');
    expect(s).toContain('<button id="prev">前へ<kbd class="kb">A・←</kbd></button>');
    expect(s).toContain('<button id="next">次へ<kbd class="kb">D・→</kbd></button>');
    expect(s).not.toContain('W・Enterキー');
  });

  it('キー操作の処理と arrowActs は4つのページで同じ', () => {
    const ps = PAGES.map((p) => parts(read(p)));
    for (const k of ['handler', 'arrowKey', 'acts'] as const) {
      for (const x of ps) expect(x[k].length).toBeGreaterThan(20);
      expect(new Set(ps.map((x) => x[k])).size).toBe(1);
    }
  });

  // キー操作の処理を取り出して、矢印キーと WASD で同じことが起きるかを、場面ごとにすべて確かめる
  describe('矢印キーは WASD と同じ動きで、何も起きない場面ではスクロールのまま', () => {
    const { handler, arrowKey, acts } = parts(read('wabun/index.html'));
    type State = { hasCard: boolean; hidden: boolean; mode: 'due' | 'all' | 'list'; ms: boolean };
    const press = (st: State, key: string, code: string, extra: Partial<KeyboardEvent> = {}) => {
      const log: string[] = [];
      const env = {
        cardEl: { querySelector: () => (st.hasCard ? {} : null) },
        grade: { hidden: st.hidden, querySelectorAll: () => [0, 1, 2].map((i) => ({ click: () => log.push('g' + i) })) },
        mode: st.mode,
        msCard: st.ms ? {} : null,
        flip: () => log.push('flip'),
        fixCard: () => log.push('fix'),
        judgeSense: (x: boolean) => log.push(x ? 'x' : 'ok'),
        backSense: () => log.push('back'),
        goNext: () => log.push('goNext'),
        document: { getElementById: (id: string) => ({ click: () => log.push(id) }) },
      };
      const fn = new Function(...Object.keys(env), arrowKey + '\n' + acts + '\nreturn ' + handler + ';')(
        ...Object.values(env),
      ) as (e: unknown) => void;
      let prevented = false;
      fn({
        key, code, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false,
        target: { tagName: 'BODY', isContentEditable: false, closest: () => null },
        preventDefault: () => { prevented = true; },
        ...extra,
      });
      return { log, prevented };
    };
    const PAIRS: [string, string][] = [['ArrowUp', 'KeyW'], ['ArrowLeft', 'KeyA'], ['ArrowDown', 'KeyS'], ['ArrowRight', 'KeyD']];
    const LETTER: Record<string, string> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
    const states: State[] = [];
    for (const hasCard of [true, false])
      for (const hidden of [true, false])
        for (const mode of ['due', 'all', 'list'] as const)
          for (const ms of [true, false]) if (hasCard || hidden) states.push({ hasCard, hidden, mode, ms });

    it.each(states)('%o', (st) => {
      for (const [arrow, code] of PAIRS) {
        const a = press(st, arrow, arrow);
        const w = press(st, LETTER[code], code);
        if (a.prevented) expect(a.log).toEqual(w.log);
        else {
          // 横取りしないのは、WASD でも何も起きない場面（カードがないときの flip は何もしない）だけ
          expect(a.log).toEqual([]);
          if (st.hasCard) expect(w.log).toEqual([]);
        }
      }
    });

    it('答えを隠しているとき：↑で答えを出し、↓はスクロールのまま（ふだんの復習では ←→ もスクロールのまま）', () => {
      const st: State = { hasCard: true, hidden: true, mode: 'due', ms: false };
      expect(press(st, 'ArrowUp', 'ArrowUp')).toEqual({ log: ['flip'], prevented: true });
      expect(press(st, 'ArrowDown', 'ArrowDown')).toEqual({ log: [], prevented: false });
      expect(press(st, 'ArrowRight', 'ArrowRight')).toEqual({ log: [], prevented: false });
    });

    it('答えを出しているとき：←↓→ で できなかった・あやしい・できた', () => {
      const st: State = { hasCard: true, hidden: false, mode: 'due', ms: false };
      expect(press(st, 'ArrowLeft', 'ArrowLeft').log).toEqual(['g0']);
      expect(press(st, 'ArrowDown', 'ArrowDown').log).toEqual(['g1']);
      expect(press(st, 'ArrowRight', 'ArrowRight').log).toEqual(['g2']);
    });

    it('答えごとの○×：→＝✓・←＝×・↓＝1つ戻る', () => {
      const st: State = { hasCard: true, hidden: false, mode: 'due', ms: true };
      expect(press(st, 'ArrowRight', 'ArrowRight').log).toEqual(['ok']);
      expect(press(st, 'ArrowLeft', 'ArrowLeft').log).toEqual(['x']);
      expect(press(st, 'ArrowDown', 'ArrowDown').log).toEqual(['back']);
    });

    it('一覧・押しっぱなし・Shift つき・入力欄では何もしない', () => {
      const on: State = { hasCard: true, hidden: false, mode: 'due', ms: false };
      expect(press({ ...on, mode: 'list' }, 'ArrowRight', 'ArrowRight')).toEqual({ log: [], prevented: false });
      expect(press(on, 'ArrowRight', 'ArrowRight', { repeat: true }).log).toEqual([]);
      expect(press(on, 'ArrowRight', 'ArrowRight', { shiftKey: true })).toEqual({ log: [], prevented: false });
      const input = { tagName: 'INPUT', isContentEditable: false, closest: () => null } as unknown as EventTarget;
      expect(press(on, 'ArrowRight', 'ArrowRight', { target: input })).toEqual({ log: [], prevented: false });
    });
  });
});

describe('本体のカード・まちがいカード：矢印キー', () => {
  it('←↓→ は A・S・D と同じ評価、↑は評価ではない', () => {
    expect(gradeOfKey('ArrowLeft')?.rating).toBe(Rating.Again);
    expect(gradeOfKey('ArrowDown')?.rating).toBe(Rating.Hard);
    expect(gradeOfKey('ArrowRight')?.rating).toBe(Rating.Good);
    expect(gradeOfKey('ArrowUp')).toBeUndefined();
    expect(gradeOfKey('a')?.rating).toBe(Rating.Again);
    expect(gradeOfKey('3')?.rating).toBe(Rating.Good);
  });

  it.each(['src/pages/Study.tsx', 'src/machigai/MachigaiApp.tsx'])('%s：↑で答えを見る、矢印キーは押しっぱなしで続けない', (p) => {
    const s = read(p);
    expect(s).toContain("e.key === 'ArrowUp'");
    expect(s).toContain("const arrow = e.key.startsWith('Arrow');");
    expect(s).toMatch(/if \(arrow && \(e\.repeat \|\| e\.shiftKey/);
    expect(s).toContain('{g.letter}・{g.mark}');
  });
});
