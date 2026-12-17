import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 古文・漢文 復習カードの「復習/日」（本人の希望・2026-12-17「70というか枚数で区切る機能」
// 「数字は自由で自分で入力する形にして、無制限ならなんもなしで数字入れたらそれまで」。docs/KOBUN330.md）。
// ページの dueInfo をそのまま動かして確かめる
const page = readFileSync(new URL('../kobun330/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
};
const CODE = [
  pick(/const RPKEY = [^\n]*\nlet REVPER = [^\n]*\nconst revLimit = [^\n]*\nconst revOut = [^\n]*\nconst revToday = [^\n]*\n[^\n]*/),
  pick(/function dueInfo\(dk\)\{[\s\S]*?\n\}/),
].join('\n');

const DAY = 86400000;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const NOW = new Date(2026, 11, 17, 20, 0).getTime();   // 2026-12-17 20:00
const TODAY = startOfDay(NOW);
const H = 3600 * 1000;

type Rec = { due: number; iv: number; first?: number; last?: number; [k: string]: unknown };
type Card = { id: string; sec: string };
type Deck = { key: string; kind: string; cards: Card[] };

function setup() {
  const deck: Deck = { key: 'k330', kind: 'tango', cards: [] };
  const DECKS = [deck];
  const SRS: Record<string, Rec> = {};
  const SEC: Record<string, string> = {};
  const store: Record<string, Record<string, unknown>> = { 'kobun330-cards-revper': {}, 'kobun330-cards-revsec': {} };
  const env = {
    DECKS, SRS, startOfDay, DAY,
    lsGet: (k: string) => store[k] || {},
    npKey: (dk: string) => dk + ':ej',
    deckOf: (dk: string) => DECKS.find((d) => d.key === dk),
    kindOf: (dk: string) => DECKS.find((d) => d.key === dk)?.kind,
    sk: (c: Card) => c.id,
    dueOf: (st: Rec) => (st ? st.due : 0),
    pool: (dk: string) => DECKS.find((d) => d.key === dk)!.cards.filter((c) => !SEC[dk] || c.sec === SEC[dk]),
    newLimit: () => 10,
    solidLimit: () => 20,
    solidIv: () => 7,
  };
  const f = new Function(...Object.keys(env), CODE + '\nreturn { dueInfo };')(...Object.values(env)) as {
    dueInfo: (dk: string) => { ids: string[]; held: number };
  };
  let n = 0;
  // 期限切れの復習（ago 日前が期限。前の日に解いた記録）
  const due = (sec: string, ago: number) => {
    const id = 'c' + n++;
    deck.cards.push({ id, sec });
    SRS[id] = { due: TODAY - ago * DAY, iv: 3, first: TODAY - 10 * DAY, last: TODAY - (ago + 3) * DAY };
    return id;
  };
  // 今日すでに復習したカード（次は明日以降）
  const done = (sec: string) => {
    const id = 'c' + n++;
    deck.cards.push({ id, sec });
    SRS[id] = { due: TODAY + 3 * DAY, iv: 3, first: TODAY - 10 * DAY, last: TODAY + 9 * H };
    return id;
  };
  // 今日「できなかった」をつけて、10分後にもう一度出るカード
  const again = (sec: string, firstToday = false) => {
    const id = 'c' + n++;
    deck.cards.push({ id, sec });
    SRS[id] = { due: NOW - 5 * 60 * 1000, iv: 0, first: firstToday ? TODAY + 8 * H : TODAY - 10 * DAY, last: NOW - 15 * 60 * 1000 };
    return id;
  };
  const fresh = (sec: string) => {
    const id = 'c' + n++;
    deck.cards.push({ id, sec });
    return id;
  };
  const setLimit = (v: number | undefined) => { const o = store['kobun330-cards-revper']; if (v === undefined) delete o['k330:ej']; else o['k330:ej'] = v; };
  const setOut = (secs: string[]) => { store['kobun330-cards-revsec']['k330:ej'] = secs; };
  return { ...f, SEC, due, done, again, fresh, setLimit, setOut };
}

const C1 = '第1章 読解必修語50', C2 = '第2章 入試必修語100', C3 = '第3章 最重要敬語30', C4 = '第4章 入試重要語100';

describe('古文単語330：復習/日', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); });

  it('空欄（上限なし）なら今までどおり：期限の古い順に全部、そのあと新規', () => {
    const s = setup();
    const a = s.due(C4, 1), b = s.due(C4, 5), c = s.due(C4, 3), nw = s.fresh(C4);
    expect(s.dueInfo('k330')).toEqual({ ids: [b, c, a, nw], held: 0 });
  });

  it('数字を入れると、その枚数まで期限の古い順に出し、残りは翌日以降に回す', () => {
    const s = setup();
    const ids = [5, 4, 3, 2, 1, 0].map((ago) => s.due(C4, ago));
    s.setLimit(4);
    expect(s.dueInfo('k330')).toEqual({ ids: ids.slice(0, 4), held: 2 });
  });

  it('区分を切りかえても1日の合計で数える（第3章で解いた分も第4章の残りから引く）', () => {
    const s = setup();
    s.done(C3); s.done(C3); s.done(C3);
    const ids = [6, 5, 4, 3, 2, 1].map((ago) => s.due(C4, ago));
    s.setLimit(5);
    s.SEC.k330 = C4;
    expect(s.dueInfo('k330')).toEqual({ ids: ids.slice(0, 2), held: 4 });
  });

  it('×のやり直しは上限に届いても出し、上限には1枚として1回だけ数える', () => {
    const s = setup();
    s.done(C4); s.done(C4);
    const x = s.again(C4);
    const rest = [3, 2].map((ago) => s.due(C4, ago));
    s.setLimit(3);   // 今日の復習は3枚（解いた2枚＋×の1枚）で上限に届いている
    expect(s.dueInfo('k330')).toEqual({ ids: [x], held: 2 });
    s.setLimit(4);
    expect(s.dueInfo('k330')).toEqual({ ids: [rest[0], x], held: 1 });
  });

  it('新規は上限に数えず、「新規/日」のとおり出す', () => {
    const s = setup();
    const x = s.again(C4, true);   // 今日初めて解いて×にした新規カード
    const d = s.due(C4, 1), nw = s.fresh(C4);
    s.setLimit(1);
    expect(s.dueInfo('k330')).toEqual({ ids: [d, x, nw], held: 0 });
  });

  it('上限に数えない区分は、数えず上限もかけない（第1・2章は全部、第3・4章だけ合わせて上限まで）', () => {
    const s = setup();
    s.done(C1); s.done(C2); s.done(C2); s.done(C3);
    const c1 = [3, 2, 1].map((ago) => s.due(C1, ago));
    const c4 = [3, 2, 1].map((ago) => s.due(C4, ago));
    s.setLimit(3);
    s.setOut([C1, C2]);
    s.SEC.k330 = C1;
    expect(s.dueInfo('k330')).toEqual({ ids: c1, held: 0 });   // 第1章は上限をこえても全部
    s.SEC.k330 = C4;
    expect(s.dueInfo('k330')).toEqual({ ids: c4.slice(0, 2), held: 1 });   // 第3章の1枚と合わせて3枚まで
  });

  it('0 を入れると、今日はもう復習を出さない（×のやり直しは出す）', () => {
    const s = setup();
    const x = s.again(C4);
    s.due(C4, 2);
    s.setLimit(0);
    expect(s.dueInfo('k330')).toEqual({ ids: [x], held: 1 });
  });
});

describe('古文単語330：復習/日の欄', () => {
  it('選ぶ形ではなく、自由に数字を入れる欄（空欄は上限なし）', () => {
    expect(page).toMatch(/<input id="revper" type="text" inputmode="numeric"[^>]*placeholder="上限なし"/);
    expect(page).toContain('id="revSecRow"');
  });
  it('値は端末ごと（localStorage）に残す', () => {
    expect(page).toContain('const RPKEY = "kobun330-cards-revper", RSKEY = "kobun330-cards-revsec";');
  });
});
