import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as CardLimits from '../src/lib/cardLimits';

// 暗記カードのページ（英語・古文漢文・地理・一問一答）の「上限設定」（本人の希望・2026-12-21。src/lib/cardLimits.ts・docs/DESIGN.md）。
// 2026-12-17〜12-21 の「新規/日」「復習/日」「定着済み/日」の欄・「上限」の行（tests/newper-unlimited・cards-revper・kobun330-revper）を置きかえた。
// ページの dueInfo をそのまま動かして確かめる
const PAGES = [
  { dir: 'wabun', ls: 'wabun-cards', doc: 'limits' },
  { dir: 'kobun330', ls: 'kobun330-cards', doc: 'k330-limits' },
  { dir: 'chiri', ls: 'chiri-cards', doc: 'chiri-limits' },
  { dir: 'ichimon', ls: 'ichimon-cards', doc: 'ichimon-limits' },
];
const DAY = 86400000;
const H = 3600 * 1000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const NOW = new Date(2026, 11, 21, 20, 0).getTime();
const TODAY = startOfDay(NOW);

type Rec = { due: number; iv: number; first?: number; last?: number; lapses?: number };
type Card = { id: string; sec?: string; imp?: string };
type Deck = { key: string; kind: string; cards: Card[] };

for (const P of PAGES) {
  const page = readFileSync(new URL(`../${P.dir}/index.html`, import.meta.url), 'utf8');
  const pick = (re: RegExp) => {
    const m = re.exec(page);
    if (!m) throw new Error(P.dir + ' not found: ' + re);
    return m[0];
  };
  const CODE = [pick(/const CL = window\.CardLimits;[\s\S]*?\nconst revToday = [^\n]*/), pick(/function dueInfo\(dk, whole\)\{[\s\S]*?\n\}/)].join('\n');

  function setup(kind = 'tango', old: Record<string, Record<string, unknown>> = {}) {
    const deck: Deck = { key: 'd1', kind, cards: [] };
    const SRS: Record<string, Rec> = {};
    const SEC: Record<string, string> = {};
    const env = {
      window: { CardLimits, CardAccount: { store: () => ({ slot: () => '' }) } },
      SRS,
      startOfDay,
      NPKEY: P.ls + '-newper',
      lsGet: (k: string) => old[k] || {},
      deckOf: () => deck,
      kindOf: () => deck.kind,
      isJ: () => deck.kind === 'juku',
      // 英語のページの鉄壁（tango）だけ、区分の枚数に合わせて散らして並べる。ここでは並びを変えない和文英訳で確かめる
      isT: () => false,
      npKey: (dk: string) => dk,
      sk: (c: Card) => c.id,
      dueOf: (st: Rec) => (st ? st.due : 0),
      pool: () => deck.cards.filter((c) => !SEC.d1 || c.sec === SEC.d1),
    };
    const f = new Function(...Object.keys(env), CODE + '\nreturn { dueInfo, LIM, limSecs, newLimit, revToday };')(...Object.values(env)) as {
      dueInfo: (dk: string, whole?: boolean) => { ids: string[]; held: number };
      LIM: CardLimits.LimStore;
      limSecs: (dk: string) => string[];
      newLimit: (dk: string) => number;
      revToday: (dk: string, today: number) => number;
    };
    let n = 0;
    const add = (sec: string, st?: Rec) => {
      const id = 'c' + n++;
      deck.cards.push(kind === 'juku' ? { id, sec: '句動詞', imp: sec } : { id, sec }); // 英熟語（英語のページ）は重要度で分ける
      if (st) SRS[id] = st;
      return id;
    };
    const due = (sec: string, ago: number, lapses = 0) => add(sec, { due: TODAY - ago * DAY, iv: 3, first: TODAY - 20 * DAY, last: TODAY - (ago + 3) * DAY, lapses });
    const done = (sec: string) => add(sec, { due: TODAY + 3 * DAY, iv: 3, first: TODAY - 20 * DAY, last: TODAY + 9 * H });
    const again = (sec: string) => add(sec, { due: NOW - 5 * 60 * 1000, iv: 0, first: TODAY - 20 * DAY, last: NOW - 15 * 60 * 1000, lapses: 1 });
    const freshToday = (sec: string) => add(sec, { due: TODAY + DAY, iv: 1, first: TODAY + 8 * H, last: TODAY + 8 * H });
    const fresh = (sec: string) => add(sec);
    const set = (v: CardLimits.LimDeck) => void f.LIM.set('d1', v);
    return { ...f, SEC, due, done, again, fresh, freshToday, set };
  }

  describe(`${P.dir}：上限設定`, () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('画面：「上限設定」ボタンと今日の枚数だけ。前の欄・「上限」の行はない', () => {
      expect(page).toContain('<button type="button" class="limbtn" id="limBtn" aria-haspopup="dialog">');
      expect(page).toContain('<span class="limnow" id="limNow"></span>');
      for (const id of ['newper', 'revper', 'solidper', 'revSecRow', 'revSecs', 'revNow']) expect(page).not.toContain(`id="${id}"`);
      // window.CardLimits を作るファイルは bridge.ts より前に読む
      expect(page.indexOf('src="/src/lib/cardLimitsPage.ts"')).toBeGreaterThan(0);
      expect(page.indexOf('src="/src/lib/cardLimitsPage.ts"')).toBeLessThan(page.indexOf(`src="/src/${P.dir}/bridge.ts"`));
      // 保存先（この端末の控えとアカウント）
      expect(page).toContain(`CL.makeStore("${P.ls}-limits" + ST.slot())`);
      expect(page).toContain(`const at = name => db.doc("data/users/" + uid + "/${P.doc.replace('limits', '')}" + name);`);
      expect(page).toContain('await LIM.attach(at("limits"), ');
    });

    it('初めは新規 10 枚・復習は上限なし（前の鉄壁・英熟語の 200 もなし）', () => {
      const t = setup();
      const ids = [5, 4, 3, 2, 1].map((ago) => t.due('A', ago));
      const nw = Array.from({ length: 12 }, () => t.fresh('A'));
      expect(t.dueInfo('d1')).toEqual({ ids: [...ids, ...nw.slice(0, 10)], held: 0 });
    });

    it('区分ごとの復習/日：その区分の今日の枚数も数え、残りだけ出す。空欄の区分は全部', () => {
      const t = setup();
      t.done('A');
      const a = [4, 3, 2].map((ago) => t.due('A', ago));
      const b = [3, 2, 1].map((ago) => t.due('B', ago));
      t.set({ r: { A: 2 } });
      expect(t.limSecs('d1')).toEqual(['A', 'B']);
      // A は今日1枚解いたので残り1枚（期限のいちばん古いもの）、B は全部。並びは期限の古い順
      expect(t.dueInfo('d1')).toEqual({ ids: [a[0], b[0], b[1], b[2]], held: 2 });
    });

    it('区分で絞って解いても、数えるのはデッキ全体（デッキの「今日」と勉強ホームはいつもデッキ全体）', () => {
      const t = setup();
      t.done('A');
      t.done('A');
      const a = [3, 2, 1].map((ago) => t.due('A', ago));
      const b = [2, 1].map((ago) => t.due('B', ago));
      t.set({ r: { A: 3, B: 1 } });
      t.SEC.d1 = 'A';
      expect(t.dueInfo('d1')).toEqual({ ids: [a[0]], held: 2 });
      expect(t.dueInfo('d1', true)).toEqual({ ids: [a[0], b[0]], held: 3 });
      expect(t.revToday('d1', TODAY)).toBe(2);
    });

    it('間違えたことのあるカードを先に選ぶ。今日の「できなかった」のやり直しは上限に届いても出す', () => {
      const t = setup();
      const old = t.due('A', 5);
      const weak = t.due('A', 1, 2);
      t.set({ r: { A: 1, B: 0 } });
      t.due('B', 1);
      const x = t.again('B');
      expect(t.dueInfo('d1')).toEqual({ ids: [weak, x], held: 2 });
      t.set({ r: { A: 2, B: 0 } });
      expect(t.dueInfo('d1').ids).toEqual([old, weak, x]);
    });

    if (P.dir === 'wabun')
      it('英熟語は重要度ごと。前のデッキ全体で1つの復習/日が残っていたら、重要度に同じくらいずつ分ける（本人の希望・2026-12-28）', () => {
        const t = setup('juku');
        const a = [4, 3, 2].map((ago) => t.due('A', ago));
        const b = [4, 3].map((ago) => t.due('B', ago));
        const c = [4, 3].map((ago) => t.due('C', ago));
        expect(t.limSecs('d1')).toEqual(['A', 'B', 'C']);
        expect(t.dueInfo('d1')).toEqual({ ids: [a[0], b[0], c[0], a[1], b[1], c[1], a[2]], held: 0 });
        t.set({ r: { A: 1, C: 0 } });
        expect(t.dueInfo('d1')).toEqual({ ids: [a[0], b[0], b[1]], held: 4 });
        t.set({ n: 7, r: { [CardLimits.ALL]: 4 } });
        expect(t.dueInfo('d1')).toEqual({ ids: [a[0], b[0], c[0], a[1]], held: 3 });
        expect(t.newLimit('d1')).toBe(7);
      });

    it('新規/日はデッキ全体で1つ。今日はじめて解いた分を引く。空欄は上限なし', () => {
      const t = setup();
      t.freshToday('A');
      t.freshToday('B');
      const nw = Array.from({ length: 5 }, (_, i) => t.fresh(i % 2 ? 'A' : 'B'));
      t.set({ n: 4 });
      expect(t.dueInfo('d1').ids).toEqual(nw.slice(0, 2));
      t.set({ n: CardLimits.NOLIM });
      expect(t.dueInfo('d1').ids).toEqual(nw);
      expect(t.newLimit('d1')).toBe(CardLimits.NOLIM);
    });

    it('区分が1つのデッキは、復習/日も1つ（ALL）', () => {
      const t = setup();
      const ids = [3, 2, 1].map((ago) => t.due('A', ago));
      expect(t.limSecs('d1')).toEqual([]);
      t.set({ r: { [CardLimits.ALL]: 2 } });
      expect(t.dueInfo('d1')).toEqual({ ids: ids.slice(0, 2), held: 1 });
    });

    it('前の欄（この端末だけ）の値は、アカウントにまだ設定がなければ引き継ぐ（復習/日は区分に等分）', () => {
      const old: Record<string, Record<string, unknown>> = { [P.ls + '-newper']: { d1: 3 }, [P.ls + '-revper']: { d1: 2 } };
      const t = setup('tango', old);
      const a = [3, 2].map((ago) => t.due('A', ago));
      const b = [3, 2].map((ago) => t.due('B', ago));
      const nw = Array.from({ length: 5 }, () => t.fresh('A'));
      expect(t.dueInfo('d1')).toEqual({ ids: [a[0], b[0], ...nw.slice(0, 3)], held: 2 });
    });
  });
}

describe('4ページの上限の決め方は同じ文字', () => {
  const block = (dir: string) => {
    const page = readFileSync(new URL(`../${dir}/index.html`, import.meta.url), 'utf8');
    const m = /function drawLimNow\(\)\{[\s\S]*?\n\}/.exec(page);
    return m ? m[0] : '';
  };
  it('「上限設定」の横の今日の枚数', () => {
    const w = block('wabun');
    expect(w).not.toBe('');
    for (const d of ['kobun330', 'chiri', 'ichimon']) expect(block(d), d).toBe(w);
  });
  it('窓の保存は、保存したらすぐ選び直す（どのページも同じ）', () => {
    for (const d of ['wabun', 'kobun330', 'chiri', 'ichimon']) {
      const page = readFileSync(new URL(`../${d}/index.html`, import.meta.url), 'utf8');
      expect(page, d).toMatch(/onSave: v => \{ LIM\.set\((npKey\()?dk\)?, v\)\.catch\(\(\) => \{\}\); buildQueue\(\); render\(\); \}/);
    }
  });
});

describe('区分・定着度は1行のボタン（4ページ同じ）', () => {
  const block = (dir: string, id = 'secs') => {
    const page = readFileSync(new URL(`../${dir}/index.html`, import.meta.url), 'utf8');
    const m = new RegExp('\\n {2}CL\\.choiceButton\\(document\\.getElementById\\("' + id + '"\\)[\\s\\S]*?\\} \\}\\);').exec(page);
    return { page, call: m ? m[0] : '' };
  };
  it('チップの行はやめ、どのページも同じ呼び方', () => {
    const w = block('wabun');
    expect(w.call).not.toBe('');
    expect(block('wabun', 'stas').call).toContain('name: "定着度"');
    for (const d of ['wabun', 'kobun330', 'chiri', 'ichimon']) {
      const b = block(d);
      expect(b.page, d).not.toContain('chips("secs"');
      expect(b.page, d).not.toContain('chips("stas"');
      expect(b.call, d).toBe(w.call);
      expect(block(d, 'stas').call, d).toBe(block('wabun', 'stas').call);
      // 窓の題名の横は上限設定と同じデッキの名前。drawFilters より前に呼ばれても使えるよう function で書く
      expect(b.page, d).toMatch(/\nfunction deckTitle\(dk\)\{/);
      expect(b.page, d).toContain('CL.openLimits({ title: deckTitle(dk),');
    }
  });
  it('ボタンの文字は「すべて」か「区分（枚数）」。複数なら短ければつなぎ、長ければ「区分nつ」（数は合計）', () => {
    const items = [
      { label: 'すべて', count: 30, value: '' },
      { label: '#1〜#10', count: 12, value: '#1〜#10' },
      { label: '#11〜#20', count: 18, value: '#11〜#20' },
    ];
    expect(CardLimits.choiceLabel(items, [], '区分')).toBe('すべて');
    expect(CardLimits.choiceLabel(items, ['#11〜#20'], '区分')).toBe('#11〜#20（18）');
    // 並びは窓の順。つなぐと10字を超えるので「区分2つ」
    expect(CardLimits.choiceLabel(items, ['#11〜#20', '#1〜#10'], '区分')).toBe('区分2つ（30）');
    // 今のデッキにない区分（別のデッキで選んだまま等）は数えない
    expect(CardLimits.choiceLabel(items, ['#41〜#50'], '区分')).toBe('すべて');
    expect(CardLimits.choiceLabel(items, ['#41〜#50', '#1〜#10'], '区分')).toBe('#1〜#10（12）');
    const sta = [
      { label: 'すべて', count: 100, value: '' },
      { label: '定着済み', count: 20, value: 'solid' },
      { label: '学習中', count: 30, value: 'learn' },
      { label: '未学習', count: 50, value: 'none' },
    ];
    expect(CardLimits.choiceLabel(sta, ['none', 'learn'], '定着度')).toBe('学習中・未学習（80）');
    expect(CardLimits.choiceLabel(sta, ['none', 'learn', 'solid'], '定着度')).toBe('定着度3つ（100）');
  });
  it('絞り込みの当てはまり（inPick）：空は「すべて」、配列はどれか', () => {
    expect(CardLimits.inPick([], 'a')).toBe(true);
    expect(CardLimits.inPick(undefined, 'a')).toBe(true);
    expect(CardLimits.inPick(['a', 'b'], 'b')).toBe(true);
    expect(CardLimits.inPick(['a', 'b'], 'c')).toBe(false);
    expect(CardLimits.inPick(['a'], undefined)).toBe(false);
    // 前の形（1つの文字）でも同じに読む
    expect(CardLimits.inPick('', 'a')).toBe(true);
    expect(CardLimits.inPick('a', 'a')).toBe(true);
    expect(CardLimits.inPick('a', 'b')).toBe(false);
  });
  it('ページは区分・定着度を配列で持ち、inPick で絞る（4ページ同じ）', () => {
    for (const d of ['wabun', 'kobun330', 'chiri', 'ichimon']) {
      const page = readFileSync(new URL(`../${d}/index.html`, import.meta.url), 'utf8');
      expect(page, d).toContain('values: SEC[deckKey] || [],');
      expect(page, d).toContain('values: STA[deckKey] || [],');
      expect(page, d).toContain('function pool(dk){ const t = STA[dk]; return basePool(dk).filter(c => CL.inPick(t, stOf(c))); }');
      expect(page, d).toContain('CL.inPick(s, c.sec)');
      expect(page, d).not.toContain('!s || c.sec === s');
      expect(page, d).toContain('CL.pickText(SEC[deckKey] || [], "区分")');
    }
  });
});
