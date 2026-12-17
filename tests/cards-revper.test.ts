import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 地理・一問一答の「復習/日」（2026-12-17 見た目の統一。古文・漢文の「復習/日」と同じ決め方。docs/CHIRI.md・docs/ICHIMON.md）。
// ページの dueInfo をそのまま動かして確かめる
const DAY = 86400000;
const H = 3600 * 1000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

type Rec = { due: number; iv: number; first?: number; last?: number };
type Card = { id: string; sec: string };

for (const name of ['chiri', 'ichimon']) {
  const page = readFileSync(new URL(`../${name}/index.html`, import.meta.url), 'utf8');
  const pick = (re: RegExp) => {
    const m = re.exec(page);
    if (!m) throw new Error(name + ' not found: ' + re);
    return m[0];
  };
  const CODE = [
    pick(/const RPKEY = [^\n]*\nlet REVPER = [^\n]*\nconst revLimit = [^\n]*\nconst revOut = [^\n]*\nconst revToday = [^\n]*\n[^\n]*/),
    pick(/function dueInfo\(dk\)\{[\s\S]*?\n\}/),
  ].join('\n');

  function setup() {
    const NOW = Date.now();
    const TODAY = startOfDay(NOW);
    const deck = { key: 'd1', cards: [] as Card[] };
    const SRS: Record<string, Rec> = {};
    const store: Record<string, Record<string, unknown>> = { [name + '-cards-revper']: {}, [name + '-cards-revsec']: {} };
    const env = {
      SRS,
      startOfDay,
      lsGet: (k: string) => store[k] || {},
      deckOf: () => deck,
      sk: (c: Card) => c.id,
      pool: () => deck.cards,
      newLimit: () => 10,
    };
    const f = new Function(...Object.keys(env), CODE + '\nreturn { dueInfo };')(...Object.values(env)) as {
      dueInfo: (dk: string) => { ids: string[]; held: number };
    };
    let n = 0;
    const add = (sec: string, st?: Rec) => {
      const id = 'c' + n++;
      deck.cards.push({ id, sec });
      if (st) SRS[id] = st;
      return id;
    };
    const due = (sec: string, ago: number) => add(sec, { due: TODAY - ago * DAY, iv: 3, first: TODAY - 10 * DAY, last: TODAY - (ago + 3) * DAY });
    const done = (sec: string) => add(sec, { due: TODAY + 3 * DAY, iv: 3, first: TODAY - 10 * DAY, last: Math.max(TODAY, NOW - H) });
    const again = (sec: string) => add(sec, { due: NOW - 60 * 1000, iv: 0, first: TODAY - 10 * DAY, last: NOW - 2 * 60 * 1000 });
    const fresh = (sec: string) => add(sec);
    const setLimit = (v: number) => (store[name + '-cards-revper'].d1 = v);
    const setOut = (secs: string[]) => (store[name + '-cards-revsec'].d1 = secs);
    return { ...f, due, done, again, fresh, setLimit, setOut };
  }

  describe(`${name}：復習/日`, () => {
    it('空欄（入れていない）なら今までどおり全部出す', () => {
      const t = setup();
      const ids = [t.due('A', 3), t.due('A', 2), t.due('B', 1)];
      const nw = t.fresh('A');
      expect(t.dueInfo('d1')).toEqual({ ids: [...ids, nw], held: 0 });
    });
    it('上限は今日すでに復習した分も数え、期限の古い順に残りだけ出す。新規は別（新規/日）', () => {
      const t = setup();
      t.done('A');
      const a = t.due('A', 3), b = t.due('A', 2);
      t.due('B', 1);
      const nw = t.fresh('A');
      t.setLimit(3);
      expect(t.dueInfo('d1')).toEqual({ ids: [a, b, nw], held: 1 });
    });
    it('今日「できなかった」をつけたカードのやり直しは、上限に届いても出す', () => {
      const t = setup();
      t.done('A');
      const ag = t.again('A');
      t.due('A', 2);
      t.setLimit(2);
      expect(t.dueInfo('d1')).toEqual({ ids: [ag], held: 1 });
    });
    it('「上限」の行で外した区分は数えず、上限もかけない', () => {
      const t = setup();
      t.done('A');
      const b1 = t.due('B', 3), a1 = t.due('A', 2);
      t.due('A', 1);
      t.setLimit(1);
      t.setOut(['A']);
      // A を外したので、今日の A の1枚は数えず、B は1枚まで、A は全部
      expect(t.dueInfo('d1').ids).toEqual([b1, a1, expect.any(String)]);
      expect(t.dueInfo('d1').held).toBe(0);
    });
    it('0 なら今日はもう復習を出さない', () => {
      const t = setup();
      t.due('A', 2);
      t.setLimit(0);
      expect(t.dueInfo('d1')).toEqual({ ids: [], held: 1 });
    });
  });
}
