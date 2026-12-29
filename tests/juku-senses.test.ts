import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 和訳表現の意味が2つ以上の熟語は、意味ごとに ✓△× をつけ、記録も意味ごとに持つ（本人の希望・2026-12-28。docs/WABUN.md）
const page = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('ページの中に見つかりません: ' + re);
  return m[0];
};
type Rec = { iv: number; ef: number; reps: number; due: number; last: number; first?: number; ms?: number; lapses?: number; g?: number; fg?: number };
type Card = { id: string; m: string; _j?: boolean; _je?: boolean; _t?: boolean; ss?: { m: string; e: string; j: string }[] };
type State = { ss: string[]; recs: (Rec | null)[]; open: boolean[]; ok: Set<number>; h: Set<number>; x: Set<number>; cur: number; c: Card };
const NOW = Date.parse('2026-12-29T03:00:00Z'), DAY = 86400000;

const setup = (SRS: Record<string, Rec>, card: Card) => {
  const queue = [card.id, 'q1', 'q2', 'q3', 'q4'];
  const env = { SRS, card, queue, NOW, saved: 0 };
  const run = new Function('env', `
    const { SRS, card, queue, NOW } = env;
    const DAY = 86400000, czOn = () => false, mode = "due", DECKS = [];
    const esc = s => s, mark = s => s, fmtIv = iv => iv + "日", mdOf = () => "1/1";
    const Date = { now: () => NOW };
    const CC = { pickRec: r => r ? Object.assign({}, r, { ms: undefined }) : null };
    const gradeRec = (c, prev, g, now) => { const iv = g === 0 ? 0 : g === 1 ? 1 : prev ? 30 : 7; return { iv, ef: 2.5, reps: 1, due: now + (iv ? iv * DAY : 600000), last: now, g }; };
    const fixRec = (c, prev, now) => ({ iv: 40, ef: 2.5, reps: 2, due: now + 40 * DAY, last: now, g: 2 });
    const solidIv = () => 7, dueOf = r => r ? r.due : 0;
    const saveAll = () => { env.saved++; }, undoPush = () => {}, render = () => {}, deck = () => ({ cards: [] }), curCard = () => card;
    let qpos = 0, allPos = 0;
    ${pick(/const JUKU_SOLID_AT = \d+;/)}
    ${pick(/const JUKU_RESTART = [^\n]*/)}
    ${pick(/const JUKU_RESET_AT = [^\n]*\nfunction jukuReset\(k\)[^\n]*\nconst jukuKey = [^\n]*/)}
    ${pick(/const sk = [^\n]*/)}
    ${pick(/const recId = [^\n]*/)}
    const splitSenses = m => m.split("；");
    ${pick(/function sensesOf\(c\)\{[\s\S]*?\n\}/)}
    ${pick(/const senseKey = [^\n]*/)}
    ${pick(/const pickRec = [^\n]*/)}
    let msCard = null;
    ${pick(/function senseState\(c\)\{[\s\S]*?\n\}/)}
    ${pick(/const senseNo = [^\n]*/)}
    ${pick(/const senseText = [^\n]*/)}
    ${pick(/function senseFront\(ms\)\{[\s\S]*?\n\}/)}
    ${pick(/function senseHTML\(ms\)\{[\s\S]*?\n\}/)}
    ${pick(/const markOf = [^\n]*/)}
    ${pick(/function submitSenses\(fix\)\{[\s\S]*?\n\}/)}
    return {
      sk, recId, sensesOf, senseKey,
      state: () => (msCard = senseState(card)),
      front: () => senseFront(msCard), back: () => senseHTML(msCard),
      submit: fix => submitSenses(fix),
    };`)(env) as {
    sk: (c: Card) => string; recId: (k: string) => string; sensesOf: (c: Card) => string[]; senseKey: (c: Card, i: number) => string;
    state: () => State | null; front: () => string; back: () => string; submit: (fix?: boolean) => void;
  };
  return { ...run, SRS, queue };
};
const card = (more: Partial<Card> = {}): Card => ({
  id: 'turn_down', m: '断る／下げる', _j: true,
  ss: [{ m: '〜を断る', e: 'She {turned down} it.', j: '彼女は{断った}。' }, { m: '下げる', e: '{Turn down} the TV.', j: '{音量を下げて}。' }], ...more,
});
const SOLID = 1794960968447;

describe('和訳表現の、意味ごとの○×', () => {
  it('意味ごとの例文がある和訳表現のカードだけ分ける。英訳表現・例文が1つのカードは今までどおり', () => {
    expect(setup({}, card()).sensesOf(card())).toEqual(['〜を断る', '下げる']);
    expect(setup({}, card({ _je: true })).state()).toBeNull();
    expect(setup({}, card({ ss: undefined })).state()).toBeNull();
  });

  it('初めてのカード：表に全部の例文、答えに同じ番号の意味と訳。×にした意味だけ早めに、もう一度出たときはその例文だけ', () => {
    const t = setup({}, card());
    const ms = t.state()!;
    expect(ms.open).toEqual([true, true]);
    expect(t.front()).toContain('①</span><p class="fcq en" lang="en">She {turned down} it.');
    expect(t.front()).toContain('②</span><p class="fcq en" lang="en">{Turn down} the TV.');
    expect(t.front()).toContain('それぞれ、色のついた部分の意味は？');
    expect(t.front()).not.toMatch(/断|下げ/);   // 表に答えを出さない
    expect(t.back()).toContain('②</span><span class="sx">下げる<span class="sj">{音量を下げて}。</span></span>');
    ms.ok.add(0); ms.x.add(1);
    t.submit();
    expect(Object.keys(t.SRS).sort()).toEqual(['turn_down', 'turn_down~s0', 'turn_down~s1']);
    expect(t.SRS['turn_down~s0'].iv).toBe(7);
    expect(t.SRS['turn_down~s1'].iv).toBe(0);
    expect(t.SRS.turn_down).toMatchObject({ iv: 0, g: 1, ms: NOW, last: NOW, first: NOW });
    expect(t.queue.indexOf('turn_down', 1)).toBe(4);
    // もう一度出たとき：×にした意味だけ
    const again = t.state()!;
    expect(again.open).toEqual([false, true]);
    expect(t.front()).not.toContain('turned down');
    expect(t.front()).toContain('②</span>');
    expect(t.front()).toContain('<p class="fcask">色のついた部分の意味は？');
    expect(t.back()).toContain('まだ復習日ではない');
  });

  it('意味ごとに分ける前の1つの記録は、すべての意味に引き継ぐ', () => {
    const old: Rec = { iv: 3, ef: 2.3, reps: 2, due: NOW - 1000, last: NOW - 3 * DAY, first: NOW - 5 * DAY, lapses: 1 };
    const t = setup({ turn_down: { ...old } }, card());
    const ms = t.state()!;
    expect(ms.recs.map((r) => [r!.iv, r!.ef, r!.reps, r!.lapses])).toEqual([[3, 2.3, 2, 1], [3, 2.3, 2, 1]]);
    ms.ok.add(0); ms.ok.add(1);
    t.submit();
    expect(t.SRS.turn_down).toMatchObject({ first: old.first, iv: 30, g: 2, lapses: 1 });
  });

  it('未学習に戻した熟語（id~r1）は、意味ごとの記録も新しいキーに付け、前の記録は書きかえない', () => {
    const before: Rec = { iv: 7, ef: 2.5, reps: 2, due: SOLID + 7 * DAY, last: SOLID, first: SOLID };
    const t = setup({ turn_down: { ...before } }, card());
    const ms = t.state()!;
    expect(ms.recs).toEqual([null, null]);   // 未学習から
    ms.ok.add(0); ms.h.add(1);
    t.submit();
    expect(Object.keys(t.SRS).sort()).toEqual(['turn_down', 'turn_down~r1', 'turn_down~r1~s0', 'turn_down~r1~s1']);
    expect(t.SRS.turn_down).toEqual(before);
    expect(t.SRS['turn_down~r1']).toMatchObject({ iv: 1, g: 1, ms: NOW });
    expect(t.state()!.recs.map((r) => r!.iv)).toEqual([7, 1]);   // 次に開いたときも、意味ごとの記録を使う
  });

  it('鉄壁のキーは前と同じ。記録のキーから元の id を取り出せる', () => {
    const t = setup({}, card());
    expect(t.senseKey({ id: 'tp-1', m: 'a；b', _t: true }, 1)).toBe('tp-1~s1');
    for (const k of ['x', 'x~s0', 'x~s12', 'x~cz', 'x~r1', 'x>je', 'x~r1>je', 'x~r1~s1']) expect(t.recId(k), k).toBe('x');
    expect(t.recId('鉄緑 1〜4 No.1')).toBe('鉄緑 1〜4 No.1');
  });
});
