import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 単語帳4ページのバグの直し（2026-12-29。本人「バグは全て先に直しといて」）
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'];
const read = (p: string) => fs.readFileSync(new URL('../' + p + '/index.html', import.meta.url), 'utf8');
const DAY = CC.DAY;
const pick = (s: string, re: RegExp) => re.exec(s)![0];
/** 日本時間の時刻（m は1が1月） */
const at = (y: number, m: number, d: number, h = 12, mi = 0) => CC.jstTime(y, m - 1, d, h, mi);

describe('「定着済みにする」：地理・一問一答は 1/4〜1/13 に押しても 1/14 までにもう一度出す（本人の決定）', () => {
  const W: CC.FixWindow[] = [[0, 4, 10, 1]];
  const md = (t: number) => CC.jstParts(t);
  const ids = Array.from({ length: 200 }, (_, i) => 'c-' + i);

  it('1/3 まで（1/4 の朝4時より前）に押した分は 1/4〜1/13', () => {
    for (const now of [at(2026, 12, 30), at(2027, 1, 3, 23), at(2027, 1, 4, 3, 59)])
      for (const id of ids) {
        const p = md(CC.fixDue(id, now, W));
        expect([p.y, p.m, p.h]).toEqual([2027, 0, 4]);
        expect(p.d).toBeGreaterThanOrEqual(4);
        expect(p.d).toBeLessThanOrEqual(13);
      }
  });

  it('1/4〜1/13 に押した分は、押した翌日〜1/14 のどこか。どの日にも散らばる', () => {
    for (let d = 4; d <= 13; d++) {
      const seen = new Set<number>();
      for (const h of [4, 12, 23])
        for (const id of ids) {
          const p = md(CC.fixDue(id, at(2027, 1, d, h), W));
          expect([p.y, p.m, p.h]).toEqual([2027, 0, 4]);
          expect(p.d).toBeGreaterThan(d);
          expect(p.d).toBeLessThanOrEqual(14);
          seen.add(p.d);
        }
      expect(seen.size).toBe(14 - d);
    }
    // 1/14 の夜0時〜4時はまだ 1/13（学習日）
    for (const id of ids) expect(md(CC.fixDue(id, at(2027, 1, 14, 2), W)).d).toBe(14);
  });

  it('期間が終わってからは、前と同じく次の年', () => {
    for (const id of ids) expect(md(CC.fixDue(id, at(2027, 1, 14, 4), W)).y).toBe(2028);
  });

  it('4つ目のない期間（英語・古文漢文）は前と同じ', () => {
    const K: CC.FixWindow[] = [[0, 4, 10], [1, 1, 20]];
    for (const id of ids) expect(md(CC.fixDue(id, at(2027, 1, 5), K)).m).toBe(1);
    expect(CC.fixLast(at(2027, 1, 5), K)).toBe(0);
    expect(CC.jstParts(CC.fixLast(at(2027, 1, 5), W)).d).toBe(14);
  });

  it.each(['chiri', 'ichimon'])('%s：忘れたことのあるカードも、期間の中で押したら 1/14 まで。ふだんは20日後のまま', (p) => {
    const s = read(p);
    const code = [pick(s, /const FIX_WINDOWS = .*;/), pick(s, /function fixDue\(id, now\)\{[\s\S]*?\n\}/), pick(s, /function fixRec\(c, prev, now\)\{[\s\S]*?\n\}/)].join('\n');
    const { fixRec } = new Function('CC', 'DAY', 'startOfDay', 'SOLID_IV', 'spreadRec', code + '\nreturn { fixRec };')(CC, DAY, CC.startOfDay, 7, (_c: object, r: object) => r) as { fixRec: (c: { id: string }, prev: object | null, now: number) => { due: number; iv: number; lapses: number } };
    const prev = { lapses: 2, ef: 2.1, reps: 3, iv: 3 };
    for (const id of ids) {
      const r = fixRec({ id }, prev, at(2027, 1, 6));
      expect(r.due).toBeGreaterThanOrEqual(at(2027, 1, 7, 4));
      expect(r.due).toBeLessThanOrEqual(at(2027, 1, 14, 4));
      expect(r.iv).toBeGreaterThanOrEqual(7);
      expect(r.lapses).toBe(2);
    }
    expect(fixRec({ id: 'x' }, prev, at(2026, 12, 30)).due).toBe(CC.startOfDay(at(2026, 12, 30)) + 20 * DAY);
  });
});

describe('朝4時をまたいだとき・今日の分の数え方', () => {
  type Env = { SRS: Record<string, { due: number; iv: number; last?: number }>; now: number; queue: string[]; qpos: number };
  const make = (p: string, env: Env) => {
    const s = read(p);
    const cards = Object.keys(env.SRS).map((id) => ({ id }));
    const code = [
      pick(s, /function relearnIds\(dk, whole\)\{[\s\S]*?\n\}/),
      pick(s, /const leftIds = .*;/),
      pick(s, /let queueDay = "";.*\nfunction buildQueue\(\)\{.*\}/),
      pick(s, /function newDay\(\)\{[\s\S]*?\n\}/),
      pick(s, /function progressOf\(cs, rest\)\{[\s\S]*?\n\}/),
    ].join('\n');
    const f = new Function(
      'E', 'CC', 'cards',
      `const Date = { now: () => E.now }, DAY = CC.DAY, startOfDay = CC.startOfDay, SRS = E.SRS, sk = c => c.id, UNDO = [1, 2], DECKS = [1], deckKey = 'd', SOLID_IV = 7, solidIv = () => 7, isChecked = k => !!SRS[k];
       const JUKU_SOLID_AT = 0, TANGO_SOLID_ATS = [], TANGO_SOLID2_ATS = [], TANGO_BATCH_ATS = [];
       let queue = [], qpos = 0;
       const deckOf = () => ({ cards }), deckAll = () => ({ cards }), pool = () => cards;
       const dueIds = () => cards.filter(c => SRS[c.id].due <= E.now).map(c => c.id);
       ${code}
       return { buildQueue, newDay, leftIds, relearnIds, progress: rest => progressOf(cards, rest), get queue(){ return queue }, UNDO };`,
    );
    return f(env, CC, cards) as { buildQueue: () => void; newDay: () => boolean; leftIds: (dk: string, whole?: boolean) => string[]; progress: (rest?: Set<string>) => { doneToday: number }; queue: string[]; UNDO: number[] };
  };

  it.each(PAGES)('%s：夜に終えて開いたまま朝4時をすぎると、新しい日の復習で作り直す', (p) => {
    const night = at(2026, 12, 29, 23), env: Env = { SRS: { a: { due: at(2026, 12, 30, 4), iv: 1, last: night }, b: { due: at(2027, 1, 5, 4), iv: 7, last: night } }, now: night, queue: [], qpos: 0 };
    const t = make(p, env);
    t.buildQueue();
    expect(t.queue).toEqual([]);
    env.now = at(2026, 12, 30, 3, 59);
    expect(t.newDay()).toBe(false);
    env.now = at(2026, 12, 30, 4, 0);
    expect(t.newDay()).toBe(true);
    expect(t.queue).toEqual(['a']);
    expect(t.UNDO).toEqual([]);   // 前の日の並びには戻さない
    expect(t.newDay()).toBe(false);
  });

  it.each(PAGES)('%s：×をつけて待っているカードは「残り」に数え、「今日解いた枚数」には入れない', (p) => {
    const now = at(2026, 12, 29, 20), env: Env = { SRS: { a: { due: now + 600000, iv: 0, last: now }, b: { due: at(2026, 12, 30, 4), iv: 1, last: now } }, now, queue: [], qpos: 0 };
    const t = make(p, env);
    expect(t.leftIds('d')).toEqual(['a']);
    expect(t.leftIds('d', true)).toEqual(['a']);
    expect(t.progress(new Set(['a'])).doneToday).toBe(1);
    env.now = now + 700000;   // 10分たっても1回だけ数える
    expect(t.leftIds('d')).toEqual(['a']);
  });

  it.each(PAGES)('%s：開いたときの描き直しと、30秒ごと・画面に戻ったときに日を確かめる', (p) => {
    const s = read(p);
    expect(s).toMatch(/function render\(\)\{\n {2}if \(!ready\) [^\n]*return; \}[^\n]*\n {2}viewKeep\(\);[^\n]*\n {2}newDay\(\);/);
    expect(s).toContain('setInterval(() => { if (document.visibilityState === "visible") dayCheck(); }, 30000);');
    expect(s).toContain('const rest = new Set(mode === "due" ? queue.slice(qpos) : leftIds(deckKey)), left = rest.size;');
    expect(s).toContain('const n = leftIds(d.key, true).length');
    expect(s).not.toMatch(/left: dueIds|s \+ dueIds/);   // 勉強ホームへの知らせも同じ数え方
  });
});

describe('キー・表示', () => {
  it.each(PAGES)('%s：Ctrl・⌘・Alt と一緒の数字、入力欄の数字では評価しない（2つのキー操作とも）', (p) => {
    const s = read(p);
    const heads = [...s.matchAll(/document\.addEventListener\("keydown", e => \{\n([^\n]*)\n/g)].map((m) => m[1]);
    expect(heads).toHaveLength(2);
    for (const h of heads) expect(h).toContain('if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;');
    expect(s.match(/isContentEditable \|\| \/\^\(INPUT\|TEXTAREA\|SELECT\)\$\/\.test/g)).toHaveLength(2);
    expect(s).toContain('.classList.remove("cur");');   // 次のカードに「記録して次へ」の枠を残さない
  });

  it('前回の間隔は「10分・1日・7日」', () => {
    expect([0, 1, 7].map(CC.ivLen)).toEqual(['10分', '1日', '7日']);
    for (const p of PAGES) {
      expect(read(p)).toContain("'前回の間隔 ' + CC.ivLen(st.iv)");
      expect(read(p)).toContain("'間隔 ' + CC.ivLen(st.iv)");
    }
  });

  it.each(PAGES)('%s：初めて解いたときの評価を残す（上限のとき、できなかった・あやしいを先に出すため）', (p) => {
    const s = read(p);
    expect(s).toMatch(/if \(!prev\) SRS\[k\]\.fg = g;/);
    expect(s).toMatch(/if \(!prev\) SRS\[k\]\.fg = 2;/);
    expect(s).toMatch(/if \(!prev\) \{ sum\.first = now; sum\.fg = g; \}/);
  });
});
