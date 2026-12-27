import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 精選漢文の重要語を送り仮名ごとのカードに分ける（本人の希望・2026-12-18。docs/KOBUN330.md）。
// 「自ら(みずから) 自ら(おのずから) だったら2枚作ってそれぞれ鉄壁みたいな感じで意味まるばつ」（「自」の4枚の例を見て「いいね」）。
// 2026-12-27 に変えた：「おんなじ送り仮名で複数の読み方はそれで一個のカードにして例えば称ふならかなふととなふを一枚カードでやった方が本試験らしくならん？」
// → 同じ送り仮名の読みは1枚（表に読みは出さない）。裏で読みごとの意味に○×
const page = readFileSync(new URL('../kobun330/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};

type YCard = { forms: string[]; items: number[]; g: number; parts: number[][] };
const Y_CODE = [
  pick(/const KBY_OKU = \{[\s\S]*?\};/), pick(/const KBY_OKU_N = \{[^\n]*/), pick(/const kbyKata = [^\n]*/),
  pick(/function kbySplit\(s\)\{[\s\S]*?\n\}/), pick(/function kbyOku\(n, f\)\{[\s\S]*?\n\}/),
  pick(/const kbyRead = [^\n]*/), pick(/function kbyCards\(y\)\{[\s\S]*?\n\}/),
].join('\n');
const { kbyCards } = new Function(Y_CODE + '\nreturn { kbyCards };')() as { kbyCards: (y: { n: string; r: string[][] }) => YCard[] };
// 意味は使わないので、読みだけのデータで確かめる（本の中身はリポジトリに置かない）
const cards = (n: string, ch: string, ...rs: string[]) =>
  kbyCards({ n, r: rs.map((r) => [r, '']) }).map((c) => c.forms.map((k) => ch + k).join('・') + ':' + c.items.join(','));
// まとめる前（12/18〜12/27）の読みごとのカード（記録の引き継ぎに使う）
const parts = (n: string, ...rs: string[]) => kbyCards({ n, r: rs.map((r) => [r, '']) }).map((c) => c.parts.map((p) => p.join(',')).join(' / '));

describe('重要語：送り仮名ごとのカード（kbyCards）', () => {
  it('同じ送り仮名で読みが2つ以上あるものは1枚（称フ＝となふ・たたふ・かなふ。本人の例）', () => {
    expect(cards('89', '称', 'となフ', 'しようス・しよう', 'たたフ', 'あグ', 'かなフ')).toEqual(['称フ:0,2,4', '称ス:1', '称グ:3']);
    expect(parts('89', 'となフ', 'しようス・しよう', 'たたフ', 'あグ', 'かなフ')).toEqual(['0 / 2 / 4', '1', '3']);
  });
  it('「自」は3枚：自ラ（みづから・おのづから）・自リ・自ル。送り仮名が違えば別のカード', () => {
    expect(cards('5', '自', 'みづかラ', 'おのづかラ', 'より・よリス', 'よル')).toEqual(['自ラ:0,1', '自リ・自リス:2', '自ル:3']);
    expect(parts('5', 'みづかラ', 'おのづかラ', 'より・よリス', 'よル')).toEqual(['0 / 1', '2', '3']);
  });
  it('同じ読みで意味がいくつもあるものは1枚（意味ごとに○×）', () => {
    expect(cards('1', '以', 'もつテ', 'もつテ', 'もつテ', 'もつテ', 'もつテ', 'もつテ', 'ひきヰル', 'もつテス')).toEqual([
      '以テ:0,1,2,3,4,5',
      '以ヰル:6',
      '以テス:7',
    ]);
    expect(parts('1', 'もつテ', 'もつテ', 'ひきヰル')).toEqual(['0,1', '2']);
  });
  it('為ル（なる・つくる）は1枚。受身・使役は訓点どおり', () => {
    expect(cards('43', '為', '〜る・〜（セ）らル', 'たり', 'ため（ニ）', 'なル', 'なス', 'つくル', 'をさム')).toEqual([
      '為:0',
      '為リ:1',
      '為ニ:2',
      '為ル:3,5',
      '為ス:4',
      '為ム:6',
    ]);
    expect(cards('47', '使', '〜しム', '〜しメバ', 'つかヒ・つかヒス', 'つかフ')).toEqual(['使ム:0', '使メバ:1', '使ヒ・使ヒス:2', '使フ:3']);
  });
  it('再読文字は左の送り仮名まで出し、同じ字の再読でない読みとは別の送り仮名にする', () => {
    expect(cards('24', '猶', 'なホ〜ノ（スルガ）ごとシ', 'なホ')).toEqual(['猶ホ〈シ〉:0', '猶ホ:1']);
    expect(cards('23', '未', 'いまダ〜ず', 'いまダシヤ')).toEqual(['未ダ〈ズ〉:0', '未ダシヤ:1']);
    expect(cards('19', '且', 'まさニ〜（セ）ントす', 'かツ', 'しばらク')).toEqual(['且ニ〈ス〉:0', '且ツ:1', '且ク:2']);
  });
  it('書き方が2つある読み（みル・みユ）は、その送り仮名どうしを同じまとまり（1枚）にする', () => {
    expect(cards('45', '見', '〜る・〜（セ）らル', 'みル・みユ', 'まみユ', 'あらはル・あらはス')).toEqual(['見:0', '見ル・見ユ・見ス:1,2,3']);
    expect(parts('45', '〜る・〜（セ）らル', 'みル・みユ', 'まみユ', 'あらはル・あらはス')).toEqual(['0', '1 / 2 / 3']);
  });
  it('字だけの読みどうしも1枚（置き字も入れる）', () => {
    expect(cards('37', '乎', 'か・や', 'かな', 'や', 'こ', '置き字（〜ニ）', '置き字（〜ニ・〜ヨリ）', '置き字（〜ヨリモ）')).toEqual(['乎:0,1,2,3,4,5,6']);
    expect(parts('37', 'か・や', 'かな', 'や', 'こ', '置き字（〜ニ）', '置き字（〜ニ・〜ヨリ）', '置き字（〜ヨリモ）')).toEqual(['0 / 1 / 2 / 3 / 4,5,6']);
  });
  it('字だけの読みと送り仮名のある読みを並べたものは、ほかに字だけの読みがなければ送り仮名のあるほうへ', () => {
    expect(cards('50', '令', '〜しム', 'れい・れいス')).toEqual(['令ム:0', '令ス:1']);
    expect(cards('75', '故', 'ゆゑニ', 'ゆゑ', 'こ・ふるシ', 'こと')).toEqual(['故ニ:0', '故・故シ:1,2,3']);
  });
  it('本の読みの書き方と訓点の送り仮名が違うものは、例文の訓点どおりに直す', () => {
    expect(cards('76', '然', 'しからバ', 'しかルニ・しかレドモ', 'しかり', 'もユ')).toEqual(['然ラバ:0', '然ルニ・然レドモ:1', '然リ:2', '然ユ:3']);
    expect(cards('100', '少', 'すくなシ', 'わかシ・をさなシ', 'しばらク（シテ）', 'まれナリ')).toEqual(['少ナシ:0', '少シ:1', '少ク:2', '少ナリ:3']);
    expect(cards('13', '与', 'ためニ', 'ともニ（ス）', 'と', 'より')).toEqual(['与ニ:0,1', '与:2', '与リハ:3']);
    expect(cards('103', '間', 'かん', 'かん', 'しばらク', 'ひそカニ')).toEqual(['間:0,1,2', '間カニ:3']);
  });
});

/* ===== 前の1字1枚のカードの記録を、読みごとのカードに引き継ぐ（applyKbySplit）===== */
type Rec = { [k: string]: number | undefined };
type SCard = { id: string; yb: string | null; idx: number[] };
const SPLIT_CODE = [
  pick(/const canon = [^\n]*/),
  pick(/const pickRec = [^\n]*/),
  pick(/function applyKbySplit\(\)\{[\s\S]*?\n\}/),
].join('\n');
const splitter = (SRS: Record<string, Rec>, cards: SCard[]) =>
  new Function('SRS', 'deckOf', 'CC', SPLIT_CODE + '\nreturn applyKbySplit;')(SRS, (k: string) => (k === 'kby' ? { cards } : null), CC) as () => boolean;
const D = (n: number) => new Date(2026, 11, n, 9).getTime();
const rec = (o: Rec): Rec => ({ ef: 2.5, iv: 3, reps: 2, lapses: 0, first: D(13), ...o });
const SELF = [
  { id: 'kb-y05~s0', yb: 'kb-y05', idx: [0] },
  { id: 'kb-y05~s1', yb: 'kb-y05', idx: [1] },
  { id: 'kb-y05~s2', yb: 'kb-y05', idx: [2] },
  { id: 'kb-y05~s3', yb: 'kb-y05', idx: [3] },
];

describe('重要語：記録の引き継ぎ（applyKbySplit）', () => {
  it('○×が1つのカードは、意味ごとの記録をそのままカードの記録にする（キーも同じ）。2回目は何もしない', () => {
    const SRS: Record<string, Rec> = {
      'kb-y05': rec({ due: D(19), last: D(16), ms: D(16) }),
      'kb-y05~s0': rec({ due: D(19), iv: 3, last: D(16) }),
      'kb-y05~s1': rec({ due: D(23), iv: 7, last: D(16), first: undefined }),
      'kb-y05~s2': rec({ due: D(17), iv: 1, last: D(16) }),
      'kb-y05~s3': rec({ due: D(23), iv: 7, last: D(16) }),
    };
    const run = splitter(SRS, SELF);
    expect(run()).toBe(true);
    expect(SRS['kb-y05~s1']).toMatchObject({ due: D(23), iv: 7, first: D(13), yk: D(16) });
    expect(SRS['kb-y05~s2']).toMatchObject({ due: D(17), iv: 1, yk: D(16) });
    expect(run()).toBe(false);
  });

  it('○×が2つ以上のカードは、意味ごとの記録をまとめてカードの記録を作る（復習日は一番早い意味、間隔は一番短い意味）', () => {
    const SRS: Record<string, Rec> = {
      'kb-y01': rec({ due: D(17), last: D(15), ms: D(15), lv: 1 }),
      ...Object.fromEntries([0, 1, 2].map((i) => ['kb-y01~s' + i, rec({ due: D(17 + i * 3), iv: 1 + i * 3, last: D(15) })])),
    };
    const run = splitter(SRS, [{ id: 'kb-y01~g0', yb: 'kb-y01', idx: [0, 1, 2] }]);
    expect(run()).toBe(true);
    expect(SRS['kb-y01~g0']).toMatchObject({ due: D(17), iv: 1, first: D(13), last: D(15), ms: D(15), yk: D(15), lv: 1 });
    expect(SRS['kb-y01~s1']).toMatchObject({ due: D(20), iv: 4 });   // 意味ごとの記録はそのまま
    expect(run()).toBe(false);
  });

  it('分けたカードをもう解いていればそのまま。古い版で前のカードをあとから解いたら引き継ぎ直す', () => {
    const SRS: Record<string, Rec> = {
      'kb-y05': rec({ due: D(19), last: D(16), ms: D(16) }),
      'kb-y05~s0': rec({ due: D(30), iv: 12, last: D(18) }),   // 分けたあとに解いた
    };
    expect(splitter(SRS, SELF.slice(0, 1))()).toBe(false);
    SRS['kb-y05~s0'] = rec({ due: D(19), last: D(16), yk: D(16) });
    SRS['kb-y05'] = rec({ due: D(25), last: D(18), ms: D(18) });
    SRS['kb-y05~s0'] = rec({ due: D(25), iv: 7, last: D(18) });   // 古い版のページで、前のカードとして解いた
    expect(splitter(SRS, SELF.slice(0, 1))()).toBe(true);
    expect(SRS['kb-y05~s0']).toMatchObject({ due: D(25), yk: D(18) });
  });

  it('前のカードの記録が意味ごとの記録より新しい（ms と last が違う）ときは、前のカードの記録を使う', () => {
    const SRS: Record<string, Rec> = {
      'kb-y05': rec({ due: D(40), iv: 20, last: D(17), ms: D(15) }),
      'kb-y05~s0': rec({ due: D(16), iv: 1, last: D(15) }),
    };
    expect(splitter(SRS, SELF.slice(0, 1))()).toBe(true);
    expect(SRS['kb-y05~s0']).toMatchObject({ due: D(40), iv: 20, yk: D(17) });
  });

  it('前のカードを解いたことがなければ何もしない（新しいカードとして出る）', () => {
    const SRS: Record<string, Rec> = {};
    expect(splitter(SRS, SELF)()).toBe(false);
    expect(Object.keys(SRS)).toEqual([]);
  });
});

/* ===== 読みごとのカードを、同じ送り仮名で1枚にまとめた分の記録（applyKbyMerge。2026-12-27）===== */
type MCard = { id: string; sb: string; idx: number[]; mg: { id: string; idx: number[] }[] | null; yb?: string };
const MERGE_CODE = [
  pick(/const canon = [^\n]*/),
  pick(/const pickRec = [^\n]*/),
  pick(/function applyKbyMerge\(now\)\{[\s\S]*?\n\}/),
  pick(/function applyKbySplit\(\)\{[\s\S]*?\n\}/),
].join('\n');
const merger = (SRS: Record<string, Rec>, cards: MCard[]) =>
  new Function('SRS', 'deckOf', 'CC', MERGE_CODE + '\nreturn { applyKbyMerge, applyKbySplit };')(SRS, (k: string) => (k === 'kby' ? { cards } : null), CC) as {
    applyKbyMerge: (now?: number) => boolean;
    applyKbySplit: () => boolean;
  };
const NOW = D(27);
// 自ラ（みづから・おのづから）：前は kb-y05~s0・kb-y05~s1 の2枚
const JI: MCard = { id: 'kb-y05~g0', sb: 'kb-y05', yb: 'kb-y05', idx: [0, 1], mg: [{ id: 'kb-y05~s0', idx: [0] }, { id: 'kb-y05~s1', idx: [1] }] };
// 而（置き字・なんぢ）：前は kb-y31~g0（置き字の2つ）と kb-y31~s4。まとめたカードの id は前の kb-y31~g0 と同じ
const JI2: MCard = { id: 'kb-y31~g0', sb: 'kb-y31', idx: [0, 1, 4], mg: [{ id: 'kb-y31~g0', idx: [0, 1] }, { id: 'kb-y31~s4', idx: [4] }] };

describe('重要語：同じ送り仮名で1枚にまとめた分の記録（applyKbyMerge）', () => {
  it('前の読みごとのカードの記録を意味ごとの記録として使い、まとめたカードの記録を作る。2回目は何もしない', () => {
    const SRS: Record<string, Rec> = {
      'kb-y05~s0': rec({ due: D(30), iv: 7, reps: 2, last: D(23), first: D(19), fg: 2, lv: 1 }),
      'kb-y05~s1': rec({ due: D(28), iv: 3, reps: 3, lapses: 1, last: D(25), first: D(20), fg: 0, g: 1 }),
    };
    const { applyKbyMerge } = merger(SRS, [JI]);
    expect(applyKbyMerge(NOW)).toBe(true);
    expect(SRS['kb-y05~g0']).toEqual({ due: D(28), iv: 3, ef: 2.5, reps: 2, lapses: 1, first: D(19), last: D(25), ms: D(25), ym: 1, g: 1, fg: 0, lv: 1 });
    expect(SRS['kb-y05~s0']).toMatchObject({ due: D(30), iv: 7 });   // 意味ごとの記録はそのまま
    expect(applyKbyMerge(NOW + 3600e3)).toBe(false);
  });

  it('まだ解いていない読みがあれば、今日の復習に出して学習中にする（その読みは新しい答え）', () => {
    const SRS: Record<string, Rec> = { 'kb-y05~s0': rec({ due: D(30), iv: 7, last: D(23) }) };
    const { applyKbyMerge } = merger(SRS, [JI]);
    expect(applyKbyMerge(NOW)).toBe(true);
    expect(SRS['kb-y05~g0']).toMatchObject({ due: NOW, iv: 0, reps: 0, last: D(23), ms: D(23), ym: 1 });
    expect(SRS['kb-y05~s1']).toBeUndefined();
    expect(applyKbyMerge(NOW + 3600e3)).toBe(false);
  });

  it('どの読みも解いていなければ何もしない（新しいカードとして出る）', () => {
    const SRS: Record<string, Rec> = {};
    expect(merger(SRS, [JI]).applyKbyMerge(NOW)).toBe(false);
    expect(Object.keys(SRS)).toEqual([]);
  });

  it('前の○×2つ以上のカードと id が同じでも、足した読みの記録まで入れて作り直す', () => {
    const SRS: Record<string, Rec> = {
      'kb-y31~g0': rec({ due: D(29), iv: 4, last: D(24), ms: D(24), lapses: 2 }),
      'kb-y31~s0': rec({ due: D(29), iv: 4, last: D(24) }),
      'kb-y31~s1': rec({ due: D(31), iv: 6, last: D(24) }),
      'kb-y31~s4': rec({ due: D(28), iv: 2, last: D(22) }),
    };
    const { applyKbyMerge } = merger(SRS, [JI2]);
    expect(applyKbyMerge(NOW)).toBe(true);
    expect(SRS['kb-y31~g0']).toMatchObject({ due: D(28), iv: 2, lapses: 2, last: D(24), ms: D(24), ym: 1 });
    expect(applyKbyMerge(NOW)).toBe(false);
  });

  it('前の○×2つ以上のカードの記録が意味ごとの記録より新しい（ms と last が違う）ときは、そのカードの記録を意味ごとの記録にする', () => {
    const SRS: Record<string, Rec> = {
      'kb-y31~g0': rec({ due: D(40), iv: 15, last: D(25), ms: D(20) }),
      'kb-y31~s0': rec({ due: D(22), iv: 2, last: D(20) }),
      'kb-y31~s1': rec({ due: D(22), iv: 2, last: D(20) }),
      'kb-y31~s4': rec({ due: D(35), iv: 9, last: D(24) }),
    };
    expect(merger(SRS, [JI2]).applyKbyMerge(NOW)).toBe(true);
    expect(SRS['kb-y31~s0']).toMatchObject({ due: D(40), iv: 15, last: D(25) });
    expect(SRS['kb-y31~s1']).toMatchObject({ due: D(40), iv: 15, last: D(25) });
    expect(SRS['kb-y31~g0']).toMatchObject({ due: D(35), iv: 9, last: D(25), ms: D(25), ym: 1 });
  });

  it('まとめたカードを解いたあとはそのまま。古い版のページで前のカードを解いたら作り直す（忘れた回数は残す）', () => {
    const SRS: Record<string, Rec> = {
      'kb-y05~g0': rec({ due: D(31), iv: 4, reps: 3, lapses: 3, last: D(27), ms: D(27), ym: 1 }),
      'kb-y05~s0': rec({ due: D(31), iv: 4, last: D(27) }),
      'kb-y05~s1': rec({ due: D(34), iv: 7, last: D(27) }),
    };
    const { applyKbyMerge } = merger(SRS, [JI]);
    expect(applyKbyMerge(NOW)).toBe(false);
    SRS['kb-y05~s1'] = rec({ due: D(29), iv: 1, last: D(28) });   // 古い版のページで「自ラ（おのづから）」を解いた
    expect(applyKbyMerge(D(28))).toBe(true);
    expect(SRS['kb-y05~g0']).toMatchObject({ due: D(29), iv: 1, lapses: 3, last: D(28), ms: D(28), ym: 1 });
  });

  it('1字1枚のカード（kb-y05）から引き継ぎ済みの印を残すので、applyKbySplit がもう一度引き継がない', () => {
    const SRS: Record<string, Rec> = {
      'kb-y05': rec({ due: D(19), last: D(16), ms: D(16) }),
      'kb-y05~s0': rec({ due: D(19), iv: 3, last: D(16), yk: D(16) }),
      'kb-y05~s1': rec({ due: D(23), iv: 7, last: D(16), yk: D(16) }),
    };
    const { applyKbyMerge, applyKbySplit } = merger(SRS, [JI]);
    expect(applyKbyMerge(NOW)).toBe(true);
    expect(SRS['kb-y05~g0']).toMatchObject({ yk: D(16) });
    expect(applyKbySplit()).toBe(false);
  });
});

describe('重要語：意味ごとの記録のキー', () => {
  it('分けたカードでも、意味ごとの記録は前のキー（kb-y01~s（本の読みの番号））を使う', () => {
    const senseKey = new Function(pick(/const senseKey = [^\n]*/) + '\nreturn senseKey;')() as (c: object, i: number) => string;
    expect(senseKey({ id: 'kb-y01~g0', sb: 'kb-y01', sk: [0, 1, 2] }, 2)).toBe('kb-y01~s2');
    expect(senseKey({ id: 'kb-y13~g3', sb: 'kb-y13', sk: [3, 4] }, 1)).toBe('kb-y13~s4');
    expect(senseKey({ id: 'k330-001' }, 1)).toBe('k330-001~s1');
  });
});
