import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL, NOLIM, choiceLabel, fromOld, inPick, makeStore, newOf, nowHtml, pickReviews, pickText, readDoc, readNum, revTotal } from '../src/lib/cardLimits';

// 暗記カードの「上限設定」（src/lib/cardLimits.ts。docs/DESIGN.md「1日の上限」。本人の希望・2026-12-21）
const DAY = 86400000;
const TODAY = new Date(2026, 11, 21).getTime();
const NOW = TODAY + 20 * 3600 * 1000;

type Rec = { due: number; last?: number; first?: number; lapses?: number; fg?: number };
type C = { id: string; sec: string; st?: Rec };

describe('数の読み方', () => {
  it('全角も読み、最初の数字のまとまりだけ使う。数字がなければ空欄（上限なし）', () => {
    expect(readNum('')).toBeNull();
    expect(readNum('なし')).toBeNull();
    expect(readNum('２０')).toBe(20);
    expect(readNum(' 15枚')).toBe(15);
    expect(readNum('0')).toBe(0);
    expect(readNum('120000')).toBe(NOLIM);
  });
  it('新規/日：入れていなければ 10、0 は 0、上限なしは 9999', () => {
    expect(newOf(undefined)).toBe(10);
    expect(newOf({})).toBe(10);
    expect(newOf({ n: 0 })).toBe(0);
    expect(newOf({ n: NOLIM })).toBe(NOLIM);
  });
  it('ふつうの画面の復習の上限は区分の数の合計。1つでも空欄なら上限なし', () => {
    const secs = ['#1〜#10', '#11〜#20', '#21〜#30'];
    expect(revTotal({ r: { '#1〜#10': 30, '#11〜#20': 40, '#21〜#30': 60 } }, secs)).toBe(130);
    expect(revTotal({ r: { '#1〜#10': 30, '#11〜#20': 40 } }, secs)).toBe(NOLIM);
    expect(revTotal({}, secs)).toBe(NOLIM);
    // 区分のないデッキは1つ（ALL）
    expect(revTotal({ r: { [ALL]: 50 } }, [])).toBe(50);
    expect(revTotal({ r: {} }, [])).toBe(NOLIM);
    // 区分が1つだけのデッキも ALL
    expect(revTotal({ r: { [ALL]: 50, A: 3 } }, ['A'])).toBe(50);
    expect(revTotal({ r: { [ALL]: 50, A: 3, B: 4 } }, ['A', 'B'])).toBe(7);
  });
  it('今日の枚数：上限なしは「/ 上限」を出さない', () => {
    expect(nowHtml({ newDone: 3, newLim: 10, revDone: 53, revLim: 200 })).toBe('今日 新規 <b>3</b> / 10・復習 <b>53</b> / 200');
    expect(nowHtml({ newDone: 0, newLim: NOLIM, revDone: 5, revLim: NOLIM })).toBe('今日 新規 <b>0</b>・復習 <b>5</b>');
  });
  it('保存の形を読む：変な値は捨てる（上限なしの 9999 は区分には入れない）', () => {
    expect(readDoc({ decks: { a: { n: 5, r: { x: 3, y: -1, z: 'q', w: NOLIM } }, b: 'x', c: { n: 1.5 } } })).toEqual({
      decks: { a: { n: 5, r: { x: 3 } }, c: {} },
    });
    expect(readDoc(null)).toEqual({ decks: {} });
    expect(readDoc({ decks: { a: { r: null }, b: { r: 'x', n: 0 }, c: null } })).toEqual({ decks: { a: {}, b: { n: 0 } } });
    for (const x of [5, 'x', { decks: null }, { decks: 'x' }]) expect(readDoc(x)).toEqual({ decks: {} });
  });
});

describe('前の欄（この端末だけ）の値を引き継ぐ', () => {
  const secs = ['A', 'B', 'C', 'D', 'E'];
  it('デッキ全体の復習/日は、区分に同じくらいずつ分ける（割り切れない分は前の区分から1ずつ）', () => {
    expect(fromOld({ r: 200, secs })).toEqual({ r: { A: 40, B: 40, C: 40, D: 40, E: 40 } });
    expect(fromOld({ r: 202, secs })).toEqual({ r: { A: 41, B: 41, C: 40, D: 40, E: 40 } });
    expect(fromOld({ r: 3, secs })!.r).toEqual({ A: 1, B: 1, C: 1, D: 0, E: 0 });
  });
  it('「上限」の行で外した区分は空欄（上限なし）', () => {
    expect(fromOld({ r: 70, out: ['A', 'B'], secs })).toEqual({ r: { C: 24, D: 23, E: 23 } });
  });
  it('区分のないデッキは1つ。新規/日もそのまま。空欄だったものは引き継がない', () => {
    expect(fromOld({ n: 20, r: 50, secs: [] })).toEqual({ n: 20, r: { [ALL]: 50 } });
    expect(fromOld({ n: NOLIM, secs })).toEqual({ n: NOLIM });
    expect(fromOld({ r: NOLIM, secs })).toBeNull();
    expect(fromOld({ secs })).toBeNull();
    expect(fromOld({ n: 0, r: 9, secs: ['A'] })).toEqual({ n: 0, r: { [ALL]: 9 } });
    expect(fromOld({ r: 9, secs: ['A', 'B'] })).toEqual({ r: { A: 5, B: 4 } });
    for (const n of [-1, 1.5, '20', null]) expect(fromOld({ n, r: n, secs })).toBeNull();
  });
});

describe('区分ごとの復習/日で今日出す復習を選ぶ', () => {
  let cards: C[] = [];
  let n = 0;
  const add = (sec: string, st?: Rec) => {
    const c = { id: 'c' + n++, sec, st };
    cards.push(c);
    return c;
  };
  const due = (sec: string, ago: number, more: Partial<Rec> = {}) => add(sec, { due: TODAY - ago * DAY, first: TODAY - 20 * DAY, last: TODAY - (ago + 3) * DAY, ...more });
  const done = (sec: string) => add(sec, { due: TODAY + 3 * DAY, first: TODAY - 20 * DAY, last: TODAY + 9 * 3600 * 1000 });
  const again = (sec: string) => add(sec, { due: NOW - 60000, first: TODAY - 20 * DAY, last: NOW - 600000, lapses: 1 });
  const pick = (r: Record<string, number> | undefined, only?: string) => {
    const list = cards.filter((c) => c.st && c.st.due <= NOW && (!only || c.sec === only)).sort((a, b) => a.st!.due - b.st!.due);
    const p = pickReviews({ due: list, all: cards, rec: (c) => c.st, dueAt: (c) => c.st!.due, sec: (c) => c.sec, r, today: TODAY });
    return { ids: list.filter((c) => p.keep.has(c)).map((c) => c.id), held: p.held };
  };
  beforeEach(() => {
    cards = [];
    n = 0;
  });

  it('空欄の区分は全部出す', () => {
    const a = [due('A', 3), due('A', 2)];
    const b = [due('B', 1)];
    expect(pick(undefined)).toEqual({ ids: [...a, ...b].map((c) => c.id), held: 0 });
    expect(pick({ B: 0 })).toEqual({ ids: a.map((c) => c.id), held: 1 });
  });
  it('区分ごとに、今日すでに復習した枚数も数えて残りの分だけ。期限の古い順', () => {
    done('A');
    const a = [5, 4, 3].map((ago) => due('A', ago));
    expect(pick({ A: 3 })).toEqual({ ids: [a[0].id, a[1].id], held: 1 });
  });
  it('間違えたことのあるカードを先に選ぶ', () => {
    const old = due('A', 5);
    const weak = due('A', 1, { lapses: 2 });
    expect(pick({ A: 1 })).toEqual({ ids: [weak.id], held: 1 });
    expect(pick({ A: 2 })).toEqual({ ids: [old.id, weak.id], held: 0 });
    const once = due('B', 1, { lapses: 1 });
    due('B', 5, { lapses: 0 });
    due('B', 4);
    expect(pick({ A: 0, B: 1 }).ids).toEqual([once.id]);
    for (const [sec, fg] of [['C', 0], ['D', 1]] as const) {   // はじめての評価が「できなかった」「あやしい」
      due(sec, 9, { fg: 2 });
      const x = due(sec, 1, { fg });
      expect(pick({ A: 0, B: 0, C: 0, D: 0, [sec]: 1 }).ids).toEqual([x.id]);
    }
  });
  it('渡す順にかかわらず、期限の古い順に選ぶ', () => {
    const cs = [2, 5, 1, 4, 3].map((ago) => due('A', ago));
    const p = pickReviews({ due: cs, all: cs, rec: (c) => c.st, dueAt: (c) => c.st!.due, sec: () => 'A', r: { A: 2 }, today: TODAY });
    expect([...p.keep].map((c) => (TODAY - c.st!.due) / DAY)).toEqual([5, 4]);
  });
  it('今日いちど見て「できなかった」カードのやり直しは、上限に届いても出す', () => {
    done('A');
    const x = again('A');
    due('A', 2);
    expect(pick({ A: 1 })).toEqual({ ids: [x.id], held: 1 });
  });
  it('今日の復習に数えるのは、今日より前に解き始めたカードを、今日の始まりちょうどから後に解いた分', () => {
    const later = { due: TODAY + 3 * DAY };
    add('A', { ...later, first: TODAY - 1, last: TODAY });
    add('A', { ...later, last: TODAY + 1 });              // はじめて解いた時刻のない、古い記録
    add('A', { ...later, first: TODAY, last: TODAY + 1 });   // 今日はじめて解いた分は、新規
    add('A', { ...later, first: TODAY + 1, last: TODAY + 1 });
    const a = [5, 4, 3].map((ago) => due('A', ago));
    expect(pick({ A: 3 })).toEqual({ ids: [a[0].id], held: 2 });
    const x = add('A', { due: TODAY + 1, first: TODAY - 1, last: TODAY });
    expect(pick({ A: 0 })).toEqual({ ids: [x.id], held: 3 });
  });
  it('数えるのはデッキ全体（区分で絞って解いていても、その区分の今日の枚数で数える）', () => {
    done('A');
    done('B');
    done('B');
    const a = [3, 2].map((ago) => due('A', ago));
    expect(pick({ A: 2, B: 2 }, 'A')).toEqual({ ids: [a[0].id], held: 1 });
  });
});

describe('保存（アカウントとこの端末）', () => {
  const ls = new Map<string, string>();
  const g = globalThis as unknown as Record<string, unknown>;
  let online = () => {};
  beforeEach(() => {
    ls.clear();
    g.localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => ls.set(k, v) };
    g.document = { addEventListener: () => {}, visibilityState: 'visible' };
    g.window = { addEventListener: (n: string, f: () => void) => n === 'online' && (online = f) };
  });
  afterEach(() => {
    delete g.localStorage;
    delete g.document;
    delete g.window;
  });
  const fakeRef = (init: unknown) => {
    const box = { data: init as unknown, sets: 0 };
    return {
      box,
      ref: {
        get: async () => ({ exists: box.data !== null, data: () => box.data }),
        set: async (d: unknown) => {
          box.data = JSON.parse(JSON.stringify(d));
          box.sets++;
        },
      },
    };
  };

  it('アカウントにまだそのデッキの設定がなければ、前の欄の値を使う', async () => {
    const st = makeStore('x-cards-limits');
    expect(st.get('d1', () => ({ n: 20 }))).toEqual({ n: 20 });
    expect(st.get('d1')).toEqual({});
    const { ref } = fakeRef({ decks: { d1: { n: 5, r: { A: 3 } } } });
    let changed = 0;
    await st.attach(ref, () => changed++);
    expect(changed).toBe(1);
    expect(st.get('d1', () => ({ n: 20 }))).toEqual({ n: 5, r: { A: 3 } });
    expect(st.account()).toBe(true);
    // 端末の控えにも残る（次に開いたとき、アカウントを読む前から同じ値）
    expect(makeStore('x-cards-limits').get('d1')).toEqual({ n: 5, r: { A: 3 } });
  });
  it('保存は読んでから書く（別の端末で変えたほかのデッキを消さない）', async () => {
    const st = makeStore('x-cards-limits');
    const { box, ref } = fakeRef({ decks: {} });
    await st.attach(ref, () => {});
    box.data = { decks: { d2: { n: 7 } } };
    await st.set('d1', { n: 3, r: { A: 1 } });
    expect(box.data).toMatchObject({ decks: { d1: { n: 3, r: { A: 1 } }, d2: { n: 7 } } });
  });
  it('この端末の控えがこわれていても動く。送れていないデッキの覚えは、設定のあるものだけ使う', async () => {
    for (const raw of ['null', '5', '{', '[]', '{"wait":{"a":1}}']) {
      ls.set('x-cards-limits', raw);
      expect(makeStore('x-cards-limits').get('d1')).toEqual({});
    }
    ls.set('x-cards-limits', JSON.stringify({ decks: { d1: { n: 7 }, d2: { n: 1 } }, wait: ['d1', 'ない', 5, null] }));
    const { ref, box } = fakeRef({ decks: { d1: { n: 5 }, d2: { n: 2 } } });
    await makeStore('x-cards-limits').attach(ref, () => {});
    expect(box.data).toMatchObject({ decks: { d1: { n: 7 }, d2: { n: 2 } } });
    expect(Object.keys((box.data as { decks: object }).decks)).toEqual(['d1', 'd2']);
    expect(JSON.parse(ls.get('x-cards-limits') ?? '')).toEqual({ decks: { d1: { n: 7 }, d2: { n: 2 } } });
  });
  it('ログインしていなければこの端末だけに保存する', async () => {
    const st = makeStore('x-cards-limits');
    await st.set('d1', { n: 0 });
    expect(st.account()).toBe(false);
    expect(JSON.parse(ls.get('x-cards-limits')!)).toEqual({ decks: { d1: { n: 0 } }, wait: ['d1'] });   // まだアカウントに送れていない印
  });
  it('つながらないときに変えた数字は、つながったときに送る（アカウントの前の数字に戻さない）', async () => {
    const { box, ref } = fakeRef({ decks: { d1: { n: 10 }, d2: { n: 10 } } });
    let off = false;
    const weak = { get: async () => { if (off) throw new Error('offline'); return ref.get(); }, set: async (d: unknown) => { if (off) throw new Error('offline'); return ref.set(d); } };
    const st = makeStore('x-cards-limits');
    await st.attach(weak, () => {});
    off = true;
    await st.set('d1', { n: 25 });
    expect(box.data).toEqual({ decks: { d1: { n: 10 }, d2: { n: 10 } } });
    // そのまま閉じて、別の端末で d2 を変え、電波のある所で開き直した
    box.data = { decks: { d1: { n: 10 }, d2: { n: 7 } } };
    off = false;
    const again = makeStore('x-cards-limits');
    await again.attach(weak, () => {});
    expect(again.get('d1')).toEqual({ n: 25 });
    expect(again.get('d2')).toEqual({ n: 7 });
    expect(box.data).toMatchObject({ decks: { d1: { n: 25 }, d2: { n: 7 } } });
    expect(JSON.parse(ls.get('x-cards-limits')!).wait).toBeUndefined();
    // 開いたままでも、電波が戻ったら送る
    off = true;
    await again.set('d2', { n: 3 });
    off = false;
    online();
    await new Promise((r) => setTimeout(r));
    expect(box.data).toMatchObject({ decks: { d1: { n: 25 }, d2: { n: 3 } } });
    const sets = box.sets;
    online();   // 送るものがなければ、書かない
    await new Promise((r) => setTimeout(r));
    expect(box.sets).toBe(sets);
  });
  it('つなぎ直しても、画面に戻ったときの読み直しは1回だけ', async () => {
    const back: (() => void)[] = [];
    g.document = { addEventListener: (_: string, f: () => void) => back.push(f), visibilityState: 'visible' };
    const { ref } = fakeRef({ decks: { d1: { n: 10 } } }), st = makeStore('x-cards-limits');
    let reads = 0;
    const counted = { ...ref, get: () => (reads++, ref.get()) };
    await st.attach(counted, () => {});
    await st.attach(counted, () => {});
    reads = 0;
    back.forEach((f) => f());
    expect(reads).toBe(1);
  });
  it('同じ名前に切りかえても（use）、端末に書けなかった数字を忘れない', async () => {
    const st = makeStore('x-cards-limits');
    g.localStorage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    await st.set('d1', { n: 3 });
    st.use('x-cards-limits');
    expect(st.get('d1')).toEqual({ n: 3 });
  });
  it('ほかの人の控えに切りかえる（use）：前の人の数字は残す', async () => {
    const st = makeStore('x-cards-limits');
    await st.set('d1', { n: 3 });
    st.use('x-cards-limits:u2');
    expect(st.get('d1')).toEqual({});
    await st.set('d1', { n: 8 });
    expect(JSON.parse(ls.get('x-cards-limits')!).decks).toEqual({ d1: { n: 3 } });
    expect(JSON.parse(ls.get('x-cards-limits:u2')!).decks).toEqual({ d1: { n: 8 } });
  });
});

describe('絞り込みのボタン（choiceLabel・inPick）', () => {
  it('ボタンの文字は「すべて」か「区分（枚数）」。複数なら短ければつなぎ、長ければ「区分nつ」（数は合計）', () => {
    const items = [
      { label: 'すべて', count: 30, value: '' },
      { label: '#1〜#10', count: 12, value: '#1〜#10' },
      { label: '#11〜#20', count: 18, value: '#11〜#20' },
    ];
    expect(choiceLabel(items, [], '区分')).toBe('すべて');
    expect(choiceLabel(items, ['#11〜#20'], '区分')).toBe('#11〜#20（18）');
    // 並びは窓の順。つなぐと10字を超えるので「区分2つ」
    expect(choiceLabel(items, ['#11〜#20', '#1〜#10'], '区分')).toBe('区分2つ（30）');
    // 今のデッキにない区分（別のデッキで選んだまま等）は数えない
    expect(choiceLabel(items, ['#41〜#50'], '区分')).toBe('すべて');
    expect(choiceLabel(items, ['#41〜#50', '#1〜#10'], '区分')).toBe('#1〜#10（12）');
    const sta = [
      { label: 'すべて', count: 100, value: '' },
      { label: '定着済み', count: 20, value: 'solid' },
      { label: '学習中', count: 30, value: 'learn' },
      { label: '未学習', count: 50, value: 'none' },
    ];
    expect(choiceLabel(sta, ['none', 'learn'], '定着度')).toBe('学習中・未学習（80）');
    expect(choiceLabel(sta, ['none', 'learn', 'solid'], '定着度')).toBe('定着度3つ（100）');
    // つないで10字までならつなぐ。1つなら長くてもそのまま
    expect([['12345', '6789'], ['12345', '67890'], ['1234567890123'], []].map((v) => pickText(v, '区分'))).toEqual(['12345・6789', '区分2つ', '1234567890123', '']);
  });
  it('絞り込みの当てはまり（inPick）：空は「すべて」、配列はどれか', () => {
    expect(inPick([], 'a')).toBe(true);
    expect(inPick(undefined, 'a')).toBe(true);
    expect(inPick(['a', 'b'], 'b')).toBe(true);
    expect(inPick(['a', 'b'], 'c')).toBe(false);
    expect(inPick(['a'], undefined)).toBe(false);
    // 前の形（1つの文字）でも同じに読む
    expect(inPick('', 'a')).toBe(true);
    expect(inPick('a', 'a')).toBe(true);
    expect(inPick('a', 'b')).toBe(false);
  });
});
