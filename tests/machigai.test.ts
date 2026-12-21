import { describe, expect, it } from 'vitest';
// @ts-expect-error tools は JavaScript（型なし）
import { fromRest, lintCard, lintDraft, mergeDrafts, pending } from '../tools/machigai-lib.mjs';
import { allPicked, dueCards, hasOpenReq, readDoc, todayCards, waiting, type MDoc } from '../src/machigai/logic';

describe('カードの機械で分かる誤り（docs/MACHIGAI.md）', () => {
  const ok = (q: string, a: string) => expect(lintCard({ q, a })).toEqual([]);
  const ng = (q: string, a: string, re: RegExp) => expect(lintCard({ q, a }).join('\n')).toMatch(re);

  it('案で見せたカードは通る', () => {
    ok('ステップ気候のうち、乾燥側（砂漠寄り）に分布する土壌は？', '栗色土');
    ok('アルカリ土類金属（2族）は典型元素か、遷移元素か？', '典型元素');
    ok('blood の oo の発音は [uː]・[ʊ]・[ʌ] のどれ？', '[ʌ]');
  });
  it('問題を見ないと答えられない問いは止める', () => {
    ng('次の図のAの都市は？', 'ケープタウン', /元の問題を見ないと/);
    ng('①〜④のうち正しいものは？', '②', /選択肢/);
  });
  it('答えが表に書いてある・2つ聞く・ぼやけた答え・長い答えは止める', () => {
    ng('ラトソルは熱帯の土壌である。この土壌は？', 'ラトソル', /表にそのまま/);
    ng('ラトソルの色は？ どこに分布する？', '赤色', /2つ以上/);
    ng('熱帯の土壌は？', 'ラトソルなど', /ぼやけ/);
    ng('河川の流況の特徴は？', '春に融雪で増え、夏から秋にかけて減り、冬は凍結して流量がほとんどなくなるため、ピークは年に1回だけになる', /裏が長い/);
    ng('エニセイ川の流量のピークは？', '融雪→5〜6月', /矢印/);
  });
  it('問いの形で終わっていない表は止める', () => {
    ng('ラトソル', '熱帯の赤い土', /問いの形/);
  });
  it('下書きには確かめたこと（chk）がいる。カードにしないときは理由がいる', () => {
    expect(lintDraft('x', { at: '2026-12-09', cards: [{ q: '栗色土が分布する気候は？', a: 'ステップ気候' }] }).join()).toMatch(/chk/);
    expect(lintDraft('x', { at: '2026-12-09', cards: [] }).join()).toMatch(/why/);
    expect(lintDraft('x', { at: '2026-12-09', cards: [], why: '計算の手順なので1枚にならない' })).toEqual([]);
  });
});

describe('依頼と下書き', () => {
  it('REST の一覧を読み、下書きがないものだけ出す', () => {
    const rest = {
      documents: [
        { name: 'p/card_req/b', fields: { kind: { stringValue: 'new' }, qid: { stringValue: 'g2019m-1-1' }, g: { integerValue: '0' }, at: { timestampValue: '2026-12-09T01:00:00Z' } } },
        { name: 'p/card_req/a', fields: { kind: { stringValue: 'new' }, qid: { stringValue: 'c2018m-1-2' }, g: { integerValue: '1' }, at: { timestampValue: '2026-12-08T01:00:00Z' } } },
      ],
    };
    const reqs = fromRest(rest);
    expect(reqs.map((r: { id: string }) => r.id)).toEqual(['a', 'b']);
    expect(reqs[0].g).toBe(1);
    expect(pending(reqs, { drafts: { a: {} } }).map((r: { id: string }) => r.id)).toEqual(['b']);
  });
  it('古い下書きは消し、新しいものを足す', () => {
    const base = { v: 1, at: '', drafts: { old: { at: '2026-08-01', cards: [] }, mid: { at: '2026-11-01', cards: [] } } };
    const out = mergeDrafts(base, { n: { at: '2026-12-09', cards: [] } }, '2026-12-09');
    expect(Object.keys(out.drafts).sort()).toEqual(['mid', 'n']);
  });
});

describe('まちがいカードの記録', () => {
  const src = { qid: 'g2019m-1-1', g: 0, ref: '地理 2019 本試 第1問 問1', t: '根拠' };
  const d: MDoc = readDoc({
    reqs: {
      r1: { ...src, kind: 'new', at: 1, st: 'wait' },
      r2: { ...src, g: 1, kind: 'new', at: 2, st: 'done' },
    },
    cards: {
      c1: { q: 'a?', a: 'b', src, at: 1 },
      c2: { q: 'c?', a: 'd', src, at: 2, s: { due: 5000, st: 2, sd: 3, e: 2.5, r: 2, l: 0, lr: 1, fr: 1 } },
      c3: { q: 'e?', a: 'f', src, at: 3, bad: { why: 'x', at: 3, req: 'r3' } },
    },
  });
  it('下書き待ちは wait だけ', () => {
    expect(waiting(d).map(([id]) => id)).toEqual(['r1']);
    expect(hasOpenReq(d, 'g2019m-1-1', 0)).toBe(true);
    expect(hasOpenReq(d, 'g2019m-1-1', 1)).toBe(false);
  });
  it('出すのは期限が来たカードで、「変」の印のものは出さない', () => {
    expect(dueCards(d, 1000).map(([id]) => id)).toEqual(['c1']);
    expect(dueCards(d, 6000).map(([id]) => id)).toEqual(['c1', 'c2']);
  });
  it('下書きの全部を決めたら済み', () => {
    const dft = { at: '2026-12-09', cards: [{ q: 'a?', a: 'b' }, { q: 'c?', a: 'd' }] };
    expect(allPicked({ ...src, kind: 'new', at: 1, st: 'wait', pick: { '0': 'add' } }, dft)).toBe(false);
    expect(allPicked({ ...src, kind: 'new', at: 1, st: 'wait', pick: { '0': 'add', '1': 'no' } }, dft)).toBe(true);
  });
});

describe('まちがいカードの上限設定（暗記カードのページと同じ決め方。src/lib/cardLimits.ts）', () => {
  const src = { qid: 'q', g: 0, ref: 'r', t: 't' };
  const NOW = new Date(2026, 11, 21, 20, 0).getTime();
  const DAY0 = new Date(2026, 11, 21, 4, 0).getTime();   // 学習日の区切り（午前4時）
  const D = 86_400_000;
  const st = (due: number, fr: number, lr: number, l = 0) => ({ due, st: 2, sd: 3, e: 2.5, r: 2, l, lr, fr });
  const cards = () => ({
    n1: { q: 'a?', a: 'b', src, at: DAY0 - D + 3 },   // きのう追加した（追加した順は n2・n3・n1）
    n2: { q: 'a?', a: 'b', src, at: DAY0 - D + 1 },
    n3: { q: 'a?', a: 'b', src, at: DAY0 - D + 2 },
    t1: { q: 'a?', a: 'b', src, at: 0, s: st(NOW + D, DAY0 + 3600_000, DAY0 + 3600_000) },   // 今日はじめて解いた
    r1: { q: 'a?', a: 'b', src, at: 0, s: st(DAY0 - 2 * D, DAY0 - 9 * D, DAY0 - 5 * D) },
    r2: { q: 'a?', a: 'b', src, at: 0, s: st(DAY0 - 3 * D, DAY0 - 9 * D, DAY0 - 6 * D, 1) },   // 忘れたことがある
    d1: { q: 'a?', a: 'b', src, at: 0, s: st(NOW + D, DAY0 - 9 * D, DAY0 + 7200_000) },   // 今日復習した
  });
  it('初めは新規 10 枚・復習は上限なし。新規は追加した順', () => {
    const t = todayCards(cards(), undefined, NOW);
    // 並びは期限（新規は追加した時刻）の早い順
    expect(t.list.map(([id]) => id)).toEqual(['r2', 'r1', 'n2', 'n3', 'n1']);
    expect([t.newDone, t.revDone, t.held, t.newLeft]).toEqual([1, 1, 0, 0]);
  });
  it('新規/日は今日はじめて解いた分を引き、復習/日は今日復習した分を引く。間違えたことのあるカードを先に', () => {
    const t = todayCards(cards(), { n: 2, r: { '*': 2 } }, NOW);
    expect(t.list.map(([id]) => id)).toEqual(['r2', 'n2']);
    expect([t.held, t.newLeft]).toEqual([1, 2]);
  });
  it('読み込むときに上限設定も読む', () => {
    expect(readDoc({ cards: {}, reqs: {}, lim: { n: 5, r: { '*': 3 } } }).lim).toEqual({ n: 5, r: { '*': 3 } });
    expect(readDoc({ cards: {}, reqs: {} }).lim).toBeUndefined();
  });
});

describe('化学のカード（2026-12-11 の試作で直した決まり）', () => {
  it('「大きい？小さい？」の選ぶ問い・反応式の答え・末尾の（注）はよい', () => {
    expect(lintCard({ q: '油脂のけん化価が大きいほど、平均分子量は大きい？小さい？', a: '小さい' })).toEqual([]);
    expect(lintCard({ q: '塩基性の電解液の正極で O₂ が還元される反応式は？', a: 'O₂＋2H₂O＋4e⁻ → 4OH⁻' })).toEqual([]);
    expect(lintCard({ q: '2-ペンタノールの脱水で得られるアルケンは何種類？（シス・トランス異性体を区別する）', a: '3種類' })).toEqual([]);
  });
  it('2つ目が「どこ」などの問いなら、2つ聞いているとして止める', () => {
    expect(lintCard({ q: 'ラトソルの色は？ どこに分布する？', a: '赤色' }).join()).toMatch(/2つ以上/);
  });
});
