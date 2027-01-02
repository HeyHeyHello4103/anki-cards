// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { closeCards } from './cards/harness';
import { runPage, withRecs } from './cards/page';

// 精選漢文の語句の「読み」と「意味」を、重要語と同じ1つの答え（○×1つ）にする（本人の希望・2026-12-29。docs/KOBUN330.md）。
// 「漢文の語句じゅうようごと揃えれん？じゅうようごは読み方と意味で一個のカードだろうからそれに揃えて」
type Ex = { d: string; j: string; s: string; i?: number };
type Card = { id: string; kind: string; sec: string; sub?: string; w: string; q: string; ss: string[]; al: string; yomi?: string; dko?: string[]; ex?: Ex | Ex[]; sks?: string[]; idx?: number[]; mg?: { id: string; idx: number[] }[] };
type Deck = { key: string; cards: Card[] };
type Fns = {
  buildKanbun: (KB: unknown) => Deck[];
  senses: (c: Card) => string[];
  senseKey: (c: object, i: number) => string;
  applyKbyMerge: (now: number) => boolean;
  applyKbySplit: () => boolean;
  kanbunFace: (c: Card, sense: null) => { ans: string[] };
};
const page = await runPage<Fns>('kobun330', { names: ['buildKanbun', 'senses', 'senseKey', 'applyKbyMerge', 'applyKbySplit', 'kanbunFace'] });
const { buildKanbun: build, senses, senseKey, applyKbyMerge, applyKbySplit, kanbunFace } = page.fns;
afterAll(closeCards);

// 本の中身はリポジトリに置かないので、形だけのデータで確かめる
const g = (id: string, sec: string, ...ss: string[]) => ({ id, sec, w: id, q: '', ss });
const KB = {
  k: [{ n: '1', sec: '否定形', p: '{不}〜', y: 'ず', k: '', m: '', x: [{ e: 'a', d: '', j: '', s: '' }] }],
  y: [{ n: '1', sec: '基本重要語', ch: '盍', r: [['なんゾ', 'どうして']], x: [] }],
  g: [
    g('fk01', '複合語', '読み　ヨミ', '意味　イミ・イミ2'),
    g('jr01', '重ねて読む語', '読み　ヨミ', '意味　イミ'),
    g('js001', '常識語・名数', '読み　ヨミ', '意味　①イミ ②イミ2'),
    { ...g('dk01', '同訓異字', '甲　イミA', '乙・丙　イミB（熟語）'), w: 'あふ（あう）' },
    { ...g('wk01', '和漢異義語', '漢文　ヨミ　イミ', '日本語　ワノイミ'), q: '漢文での読みと意味は？（日本語の意味との違いも）' },
  ],
  f: [{ id: 'sai-1', sec: '再読文字', p: '{未}ダ', q: '', ss: ['読み　ヨミ', '意味　イミ'] }],
};
const decks = build(KB);
const deck = (k: string) => decks.find((d) => d.key === k)!.cards;
const goku = (id: string) => deck('kbg').find((c) => c.id === 'kb-g-' + id)!;

describe('語句：読みと意味を1つの答えにする（kbgOne）', () => {
  it('「読み」「意味」の2つは、重要語と同じ「読み　意味」の1つにする（複合語・重ねて読む語・漢文常識語）', () => {
    expect(goku('fk01').ss).toEqual(['ヨミ　イミ・イミ2']);
    expect(goku('jr01').ss).toEqual(['ヨミ　イミ']);
    expect(goku('js001').ss).toEqual(['ヨミ　①イミ ②イミ2']);
    expect(deck('kby')[0].ss).toEqual(['なんゾ　どうして']);   // 重要語の形
    for (const c of [goku('fk01'), goku('jr01'), goku('js001'), deck('kby')[0]]) expect(c.al).toBe('読みと意味');
  });
  it('同訓異字は、答えの1行ごとに字と読みから意味を答えるカード（本人の希望・2026-12-31「漢字矢印日本語以外消せ」→作り直す）', () => {
    expect(goku('dk01')).toBeUndefined();   // 前の逆向きのカード（表が読み）は出さない
    expect(goku('dk01-1')).toMatchObject({ sec: '同訓異字', w: '甲', yomi: 'あふ', q: '「あふ」と読むときの意味は？', ss: ['イミA'], al: '意味', dko: ['乙・丙　イミB（熟語）'] });
    expect(goku('dk01-2')).toMatchObject({ w: '乙・丙', ss: ['イミB（熟語）'], dko: ['甲　イミA'] });
    expect(senses(goku('dk01-1'))).toEqual([]);   // 答えは1つ（カードの○×）
    const f = kanbunFace(goku('dk01-2'), null) as unknown as { front: string; ask: string; ans: string[] };
    expect(f.front).toContain('乙・丙');
    expect(f.ask).toBe('「あふ」と読むときの意味は？');
    expect(f.ans.join('')).toMatch(/意味.*イミB（熟語）.*同じ読みの字.*甲　イミA/s);
  });
  it('カードIDと区分は前と同じ（記録がそのまま続く）。ほかのデッキは変えない', () => {
    expect(deck('kbg').map((c) => c.id)).toEqual(['kb-g-fk01', 'kb-g-jr01', 'kb-g-js001', 'kb-g-dk01-1', 'kb-g-dk01-2', 'kb-g-wk01~s0']);
    expect([goku('js001').sec, goku('js001').sub]).toEqual(['漢文常識語', '漢文常識語（名数）']);
    expect(deck('kbfu')[0].ss).toHaveLength(2);
  });
  it('1つにしたカードは意味ごとの○×にならず（senses が空）、カードの記録（kb-g-fk01）で出題する', () => {
    expect(senses(goku('fk01'))).toEqual([]);
  });
  it('答えの見出しはカードの al（重要語と同じ「読みと意味」）', () => {
    expect(kanbunFace(goku('fk01'), null).ans[0]).toMatch(/読みと意味.*ヨミ　イミ・イミ2/s);
  });
});

describe('語句：和漢異義語は漢文での読みと意味だけにする（kbgWakan）', () => {
  // 「絶対日本語の意味いらない」（本人の希望・2027-01-02）
  const wk = goku('wk01~s0');
  it('日本語での意味は、問いにも答えにも出さない。答えは1つ（カードの○×）', () => {
    expect(goku('wk01')).toBeUndefined();
    expect(wk).toMatchObject({ sec: '和漢異義語', w: 'wk01', ss: ['ヨミ　イミ'], al: '読みと意味' });
    expect(senses(wk)).toEqual([]);
    const f = kanbunFace(wk, null) as unknown as { ask: string; ans: string[] };
    expect(f.ask).toBe('漢文での読みと意味は？');
    expect(f.ans.join('')).toMatch(/読みと意味.*ヨミ　イミ/s);
    expect(f.ans.join('')).not.toMatch(/日本語|ワノイミ/);
  });

  type Rec = Record<string, number | undefined>;
  const D = (n: number) => new Date(2026, 11, n, 9).getTime();
  const rec = (o: Rec): Rec => ({ ef: 2.5, iv: 3, reps: 2, lapses: 0, first: D(20), ...o });
  const split = (SRS: Record<string, Rec>) => () => {
    (page.decks.deckOf('kbg') as unknown as Deck).cards = [wk];
    return withRecs(page, SRS, applyKbySplit);
  };
  it('漢文の答えの記録がそのまま続く。日本語の答えの×は入らない。前の記録は消さない。2回目は何もしない', () => {
    const SRS: Record<string, Rec> = {
      'kb-g-wk01': rec({ due: D(28), iv: 0, lapses: 2, last: D(27), ms: D(27) }),
      'kb-g-wk01~s0': rec({ due: D(35), iv: 8, last: D(27), first: undefined }),
      'kb-g-wk01~s1': rec({ due: D(28), iv: 0, lapses: 2, last: D(27) }),
    };
    const before = structuredClone(SRS), run = split(SRS);
    expect(run()).toBe(true);
    expect(SRS['kb-g-wk01~s0']).toEqual({ ...before['kb-g-wk01~s0'], first: D(20), yk: D(27) });
    expect(SRS['kb-g-wk01']).toEqual(before['kb-g-wk01']);
    expect(SRS['kb-g-wk01~s1']).toEqual(before['kb-g-wk01~s1']);
    expect(run()).toBe(false);
  });
  it('和漢異義語と同じ語の漢文常識語13枚は出さない（KBG_HIDE。「あーほな外してもらおっか」）。ほかの常識語は出す', () => {
    const ids = (...xs: string[]) => build({ ...KB, g: xs.map((x) => g(x, x.startsWith('js') ? '常識語・人や人称' : '和漢異義語', '漢文　ヨミ　イミ', '日本語　イミ')) }).find((d) => d.key === 'kbg')!.cards.map((c) => c.id);
    const hide = ['004', '005', '013', '014', '015', '016', '021', '022', '023', '025', '030', '093', '094'].map((n) => 'js' + n);
    expect(ids('wk05', 'js001', ...hide, 'js017')).toEqual(['kb-g-wk05~s0', 'kb-g-js001', 'kb-g-js017']);
  });
  it('まだ解いていないカードは新しいカードのまま', () => {
    const SRS: Record<string, Rec> = {};
    expect(split(SRS)()).toBe(false);
    expect(SRS).toEqual({});
  });
});

describe('語句：同じ語の読み・意味ちがいを1枚にまとめる（kbgMerge）', () => {
  // 「おんなじように語句カードも複数意味のやつよみかたちがうくても一個にまとめて」（本人の希望・2026-12-29）
  const ex = (d: string) => ({ d, j: d + 'の訳', s: '' });
  const two = (id: string, w: string, y: string, m: string, d?: string) => ({ ...g(id, '複合語', '読み　' + y, '意味　' + m), w, ...(d ? { ex: ex(d) } : {}) });
  const cards = build({
    ...KB,
    g: [two('fk02', '而已', 'ノミ', 'だけ', 'x'), two('fk03a', '為人（ひととなり）', 'ひとトなり', '人柄', 'a'), two('fk03b', '為人（ひとのために）', 'ひとノためニ', '人のために', 'b'),
      two('fk17a', '所以（理由）', 'ゆゑん', '理由', 'c'), two('fk17b', '所以（手段）', 'ゆゑん', '手段'), two('fk11a', '庶幾（こひねがはくは）', 'こひねがハクハ', 'どうか')],
  }).find((d) => d.key === 'kbg')!.cards;
  const hito = cards.find((c) => c.id === 'kb-g-fk03')!;

  it('1枚にして、表は語だけ、答えは①②ごと（重要語と同じ形）。相手がいないものと、ほかのカードはそのまま', () => {
    expect(cards.map((c) => c.id)).toEqual(['kb-g-fk02', 'kb-g-fk03', 'kb-g-fk17', 'kb-g-fk11a']);
    expect(hito).toMatchObject({ w: '為人', q: '読みと意味は？',   // 答えの数（（2つ））は表を組む共通の関数が付ける（src/cards/face.ts）
       al: '読みと意味', ss: ['①ひとトなり　人柄', '②ひとノためニ　人のために'] });
    expect(cards[2]).toMatchObject({ w: '所以', ss: ['①ゆゑん　理由', '②ゆゑん　手段'] });
    expect(cards[0]).toMatchObject({ w: '而已', ss: ['ノミ　だけ'], ex: ex('x') });
  });
  it('例文は答えの番号つきで両方', () => {
    expect(hito.ex).toEqual([{ i: 1, ...ex('a') }, { i: 2, ...ex('b') }]);
    expect(cards[2].ex).toEqual([{ i: 1, ...ex('c') }]);
  });
  it('答えごとの記録のキーは、まとめる前のカードの id', () => {
    expect([0, 1].map((i) => senseKey(hito, i))).toEqual(['kb-g-fk03a', 'kb-g-fk03b']);
    expect(senseKey(cards[0], 0)).toBe('kb-g-fk02~s0');
  });

  type Rec = Record<string, number | undefined>;
  const D = (n: number) => new Date(2026, 11, n, 9).getTime();
  const rec = (o: Rec): Rec => ({ ef: 2.5, iv: 3, reps: 2, lapses: 0, first: D(20), ...o });
  const merge = (SRS: Record<string, Rec>) => (now: number) => {
    (page.decks.deckOf('kbg') as unknown as Deck).cards = cards;
    return withRecs(page, SRS, () => applyKbyMerge(now));
  };
  it('前の2枚の記録から、まとめたカードの記録を作る（復習日は早いほう、間隔は短いほう）。2回目は何もしない', () => {
    const SRS: Record<string, Rec> = {
      'kb-g-fk03a': rec({ due: D(30), iv: 7, last: D(23), ms: D(23) }),
      'kb-g-fk03b': rec({ due: D(28), iv: 3, last: D(25), lapses: 1, ms: D(25) }),
    };
    const run = merge(SRS);
    expect(run(D(27))).toBe(true);
    expect(SRS['kb-g-fk03']).toMatchObject({ due: D(28), iv: 3, lapses: 1, first: D(20), last: D(25), ms: D(25), ym: 1 });
    expect(SRS['kb-g-fk03a']).toMatchObject({ due: D(30), iv: 7 });
    expect(run(D(27) + 3600e3)).toBe(false);
  });
  it('片方しか解いていなければ今日の復習に出し、どちらも解いていなければ何もしない', () => {
    const SRS: Record<string, Rec> = { 'kb-g-fk17a': rec({ due: D(30), iv: 7, last: D(23) }) };
    expect(merge(SRS)(D(27))).toBe(true);
    expect(SRS['kb-g-fk17']).toMatchObject({ due: D(27), iv: 0, reps: 0, ym: 1 });
    expect(Object.keys(SRS).sort()).toEqual(['kb-g-fk17', 'kb-g-fk17a']);
  });
});
