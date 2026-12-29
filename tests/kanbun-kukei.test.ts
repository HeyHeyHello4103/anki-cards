import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 精選漢文の句形のデッキを例文のカードにする（本人の希望・2026-12-21。docs/KOBUN330.md）。
// 「例文は重要語のやつだけにして句法はいまのやつ消して例文を入れ込む」
const page = readFileSync(new URL('../kobun330/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};

type Card = { id: string; kind: string; sec: string; n: string; ref?: { id: string; memo?: string } };
type Deck = { key: string; label: string; cards: Card[] };
const CODE = [
  pick(/const KNUM = [^\n]*/),
  pick(/const KBY_OKU = \{[\s\S]*?\};/), pick(/const KBY_OKU_N = \{[^\n]*/), pick(/const kbyKata = [^\n]*/),
  pick(/function kbySplit\(s\)\{[\s\S]*?\n\}/), pick(/function kbyOku\(n, f\)\{[\s\S]*?\n\}/),
  pick(/const kbyRead = [^\n]*/), pick(/function kbyCards\(y\)\{[\s\S]*?\n\}/),
  pick(/const KB_KX = \{[\s\S]*?\n\};/), pick(/const KB_HIDE = [^\n]*/), pick(/const KBG_MERGE = [^\n]*/), pick(/function kbgMerge\(cs\)\{[\s\S]*?\n\}/), pick(/function buildKanbun\(KB\)\{[\s\S]*?\n\}/),
].join('\n');
const build = (KB: unknown) => new Function('KB', 'const DECKS = [];\n' + CODE + '\nbuildKanbun(KB);\nreturn DECKS;')(KB) as Deck[];

// 本の中身はリポジトリに置かないので、形だけのデータで確かめる
const ex = (e: string) => ({ e, d: '', j: '', s: '' });
const KB = {
  k: [
    { n: '1', sec: '否定形', p: '{不}〜', y: 'ず', k: '', m: '', memo: 'ポイント1', x: [ex('a')] },
    { n: '8', sec: '否定形', p: '{不}{可}〜', y: '', k: '', m: '', x: [ex('b'), ex('c')] },
    { n: '13', sec: '否定形', p: '{常}{不}〜', y: '', k: '', m: '' },
    { n: '18r1', sec: '否定形', p: '{無}〜', y: '', k: '', m: '' },
    { n: '29', sec: '疑問形', p: '{安}〜', y: '', k: '', m: '', q: '（理由を問う）', x: [] },
    { n: '52r1', sec: '反語形', p: '{何}ゾ{必}ズシモ〜（セ）ン', y: '', k: '', m: '' },
    { n: '99', sec: '反語形', p: '{豈}〜', y: '', k: '', m: '' },
  ],
  y: [{ n: '1', sec: '基本重要語', ch: '以', r: [['もつテ', '']], x: [{ i: 1, e: 'x', d: '', j: '', s: '' }] }],
  g: [],
  f: [],
};

describe('句形のデッキは例文のカード（buildKanbun）', () => {
  const decks = build(KB);
  const deck = (k: string) => decks.find((d) => d.key === k)!;
  it('句形は例文ごとに1枚（カードIDは前に例文のデッキにあったときと同じ）。例文のない句形だけ句形だけのカードを残す', () => {
    expect(deck('kb').cards.map((c) => c.id)).toEqual(['kb-e001-1', 'kb-e008-1', 'kb-e008-2', 'kb-e052r1-k1', 'kb-099']);
    expect(deck('kb').cards.map((c) => c.kind)).toEqual(['e', 'e', 'e', 'e', 'k']);
  });
  it('例文がなく有名でない3つ（No.13・No.18 関連・No.29）は出さない（本人の希望・2026-12-21）', () => {
    expect(deck('kb').cards.some((c) => ['13', '18r1', '29'].includes(c.n))).toBe(false);
  });
  it('例文のカードは句形の中身（ポイントなど）を読む。区分は句形と同じ4つ', () => {
    const c = deck('kb').cards[0];
    expect(c.ref?.id).toBe('kb-001');
    expect(c.ref?.memo).toBe('ポイント1');
    expect(c.sec).toBe('否定');
    expect(deck('kb').cards[3].sec).toBe('疑問・反語・詠嘆');
  });
  it('例文のデッキは重要語の例文だけ', () => {
    expect(deck('kbex').cards.map((c) => c.id)).toEqual(['kb-ey01-1']);
    expect(deck('kbex').cards.every((c) => c.kind === 'ye')).toBe(true);
  });
  it('デッキの並び（句形が親）と名前は今までどおり', () => {
    expect(decks.map((d) => d.key + ':' + d.label)).toEqual(['kb:句形', 'kby:重要語', 'kbg:語句', 'kbex:例文', 'kbfu:基礎']);
  });
});

describe('句形の例文のカードの表と答え', () => {
  it('見出しは「句形」。答えの面に句形の読み・意味とポイントを出す', () => {
    const body = pick(/\} else if \(c\.kind === "e"\) \{[\s\S]*?\} else if \(c\.kind === "y"\)/);
    expect(body).toContain("head = '句形　'");
    expect(body).toContain('row("ポイント", esc(c.ref.memo))');
    expect(body).toContain('row("書き下し文"');
  });
});

// 本に例文のない句形に足した過去問（共テ・センター本試）の例文（2026-12-21）
describe('過去問の例文（KB_KX）', () => {
  const code = [pick(/const KBN = \(\(\) => \{[\s\S]*?\n\}\)\(\);/), pick(/const KB_KX = \{[\s\S]*?\n\};/)].join('\n');
  type Order = { out: { ch: string; first?: boolean; re?: boolean }[]; errs: string[] };
  const { KBN, KB_KX } = new Function(code + '\nreturn { KBN, KB_KX };')() as {
    KBN: { order: (s: string) => Order };
    KB_KX: Record<string, { e: string; d: string; j: string; s: string }[]>;
  };
  const read = (e: string) => KBN.order(e).out.map((c) => c.ch + (c.first ? '(1)' : c.re ? '(2)' : '')).join('');
  it('本試に出た3つ（何必・似・猶〜ごとし）と、有名な8つ（論語・孟子・蘭亭序・左伝）。本に例文のない14のうち、外した3つ以外すべて', () => {
    expect(Object.keys(KB_KX)).toEqual(['20', '23r1', '42r1', '46r1', '52r1', '61r2', '62r1', '77r2', '89r1', '96r1', '96r2']);
    expect(Object.values(KB_KX).every((xs) => xs.length === 1 && xs.every((x) => x.e && x.d && x.j && x.s))).toBe(true);
  });
  it('返り点どおりに読むと書き下し文の順になる（読み残し・2回読みなし）', () => {
    Object.values(KB_KX).flat().forEach((x) => expect(KBN.order(x.e).errs).toEqual([]));
    expect(read(KB_KX['52r1'][0].e)).toBe('人子何必親生。');
    expect(read(KB_KX['96r1'][0].e)).toBe('此迂回似、還甚便捷。');
    expect(read(KB_KX['96r2'][0].e)).toBe('其猶(1)線矢与猶(2)也。');
    expect(read(KB_KX['20'][0].e)).toBe('猶之以懐興不能不。');
    expect(read(KB_KX['23r1'][0].e)).toBe('万千取焉、千百取焉、多不為不矣。');
    expect(read(KB_KX['42r1'][0].e)).toBe('悪其民父母為在也。');
    expect(read(KB_KX['61r2'][0].e)).toBe('宜乎、百姓我愛謂也。');
    expect(read(KB_KX['62r1'][0].e)).toBe('顔淵曰、願善伐無、労施無。');
    expect(read(KB_KX['77r2'][0].e)).toBe('管仲微、吾其被髪左衽矣。');
    expect(read(KB_KX['89r1'][0].e)).toBe('聖人非自、外寧必内憂有。');
  });
  it('本に例文がある句形には足さない', () => {
    const decks = build({ k: [{ n: '52r1', sec: '反語形', p: '', y: '', k: '', m: '', x: [ex('book')] }], y: [], g: [], f: [] });
    expect(decks[0].cards.map((c) => c.id)).toEqual(['kb-e052r1-1']);
  });
});

