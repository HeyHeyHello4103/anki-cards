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
  pick(/const kbyHira = [^\n]*/), pick(/const kbyRead = [^\n]*/), pick(/function kbyCards\(y\)\{[\s\S]*?\n\}/),
  pick(/function buildKanbun\(KB\)\{[\s\S]*?\n\}/),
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
  ],
  y: [{ n: '1', sec: '基本重要語', ch: '以', r: [['もつテ', '']], x: [{ i: 1, e: 'x', d: '', j: '', s: '' }] }],
  g: [],
  f: [],
};

describe('句形のデッキは例文のカード（buildKanbun）', () => {
  const decks = build(KB);
  const deck = (k: string) => decks.find((d) => d.key === k)!;
  it('句形は例文ごとに1枚（カードIDは前に例文のデッキにあったときと同じ）。例文のない句形だけ句形だけのカードを残す', () => {
    expect(deck('kb').cards.map((c) => c.id)).toEqual(['kb-e001-1', 'kb-e008-1', 'kb-e008-2', 'kb-013', 'kb-018r1', 'kb-029']);
    expect(deck('kb').cards.map((c) => c.kind)).toEqual(['e', 'e', 'e', 'k', 'k', 'k']);
  });
  it('例文のカードは句形の中身（ポイントなど）を読む。区分は句形と同じ4つ', () => {
    const c = deck('kb').cards[0];
    expect(c.ref?.id).toBe('kb-001');
    expect(c.ref?.memo).toBe('ポイント1');
    expect(c.sec).toBe('否定');
    expect(deck('kb').cards[5].sec).toBe('疑問・反語・詠嘆');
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
