import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 暗記カードのページで共通の処理（src/lib/cardCore.ts）。1日の区切りを朝4時に（2026-12-25、コードの点検。本人「全部直して」「みんなのデータとか消さないように」）
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'] as const;
const at = (m: number, d: number, h = 0, min = 0) => new Date(m >= 12 ? 2026 : 2027, m - 1, d, h, min).getTime();
const DAY = 86400000;

describe('1日の区切りは朝4時（勉強ホームの今日やることと同じ）', () => {
  it('夜0時〜4時は前の日、朝4時から次の日', () => {
    expect(CC.startOfDay(at(12, 25, 20))).toBe(at(12, 25, 4));
    expect(CC.startOfDay(at(12, 26, 1, 30))).toBe(at(12, 25, 4));
    expect(CC.startOfDay(at(12, 26, 3, 59))).toBe(at(12, 25, 4));
    expect(CC.startOfDay(at(12, 26, 4))).toBe(at(12, 26, 4));
    expect(CC.dayKey(at(12, 26, 1, 30))).toBe('2026-12-25');
    expect(CC.dayKey(at(12, 26, 4))).toBe('2026-12-26');
  });

  it('復習日は朝4時：今日の始まり＋n日も朝4時', () => {
    const t = CC.startOfDay(at(12, 26, 2)) + 3 * DAY;
    expect(t).toBe(at(12, 28, 4));
    expect(CC.mdOf(t)).toBe('12/28');
  });
});

describe('前の版の復習日（夜0時）を同じ日の朝4時に置き直す（alignDues）', () => {
  it('夜0時ちょうどの due だけ朝4時にする。日付・ほかの値は変えない。何度呼んでも同じ', () => {
    const srs: Record<string, { due?: number; iv?: number; last?: number; fx?: number } | null> = {
      a: { due: at(1, 10), iv: 20, last: at(12, 20, 21), fx: 1 },
      b: { due: at(12, 26, 4), iv: 3 },              // もう朝4時
      c: { due: at(12, 25, 21, 10), iv: 0 },         // できなかった（10分後）
      d: { due: 0, iv: 0 },
      e: null,
      's~s1': { due: at(2, 3), iv: 40 },              // 意味ごとの記録
    };
    expect(CC.alignDues(srs)).toBe(true);
    expect(srs.a).toEqual({ due: at(1, 10, 4), iv: 20, last: at(12, 20, 21), fx: 1 });
    expect(srs.b!.due).toBe(at(12, 26, 4));
    expect(srs.c!.due).toBe(at(12, 25, 21, 10));
    expect(srs.d!.due).toBe(0);
    expect(srs.e).toBeNull();
    expect(srs['s~s1']!.due).toBe(at(2, 3, 4));
    expect(Object.keys(srs)).toEqual(['a', 'b', 'c', 'd', 'e', 's~s1']);   // 記録は消さない
    expect(CC.alignDues(srs)).toBe(false);
  });

  it('置き直した復習日は、新しい区切りでも同じ日に数える', () => {
    const srs = { a: { due: at(1, 10) } };
    CC.alignDues(srs);
    expect(CC.startOfDay(srs.a.due)).toBe(at(1, 10, 4));
    expect(CC.mdOf(srs.a.due)).toBe('1/10');
    // 1/10 の夜0時〜4時（まだ 1/9 の学習日）には出ない。朝4時から出る
    expect(srs.a.due <= at(1, 10, 2)).toBe(false);
    expect(srs.a.due <= at(1, 10, 4)).toBe(true);
  });
});

describe('「定着済みにする」の確認の日（fixDue）', () => {
  const W1: CC.FixWindow[] = [[0, 4, 10]];
  const W2: CC.FixWindow[] = [[0, 4, 10], [1, 1, 20]];
  it('now より後に始まるいちばん早い期間の中の、id で決まる日（朝4時）', () => {
    for (let i = 0; i < 50; i++) {
      const id = 'x-' + i;
      const a = new Date(CC.fixDue(id, at(12, 25, 10), W2));
      expect([a.getFullYear(), a.getMonth(), a.getHours()]).toEqual([2027, 0, 4]);
      expect(a.getDate()).toBeGreaterThanOrEqual(4);
      expect(a.getDate()).toBeLessThanOrEqual(13);
      const b = new Date(CC.fixDue(id, at(1, 4, 5), W2));
      expect([b.getFullYear(), b.getMonth()]).toEqual([2027, 1]);
      expect(b.getDate()).toBeLessThanOrEqual(20);
      const c = new Date(CC.fixDue(id, at(1, 4, 5), W1));
      expect([c.getFullYear(), c.getMonth()]).toEqual([2028, 0]);
      // 同じ id ならどの端末でも同じ日
      expect(CC.fixDue(id, at(12, 25, 10), W2)).toBe(CC.fixDue(id, at(12, 30, 23), W2));
    }
  });
});

describe('4つのページが共通の処理を使う', () => {
  it.each(PAGES)('%s：cardCorePage を bridge.ts より前に読み、日付は CardCore のものを使う', (p) => {
    const s = read(p + '/index.html');
    const i = s.indexOf('<script type="module" src="/src/lib/cardCorePage.ts"></script>');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(s.indexOf(`src="/src/${p}/bridge.ts"`));
    expect(s).toContain('const CC = window.CardCore, DAY = CC.DAY, LSKEY');
    expect(s).toMatch(/\nconst startOfDay = CC\.startOfDay;/);
    expect(s).toMatch(/\nconst mdOf = CC\.mdOf;/);
    expect(s).toMatch(/\nconst idHash = CC\.idHash;/);
    expect(s).toContain('  return CC.fixDue(id, now, FIX_WINDOWS);');
    expect(s).toContain('const now = Date.now(), day = CC.dayKey(now);');
    expect(s).not.toMatch(/setHours\(0,\s*0,\s*0,\s*0\)/);   // 夜0時の区切りは残っていない
  });

  it.each(PAGES)('%s：記録を読んだとき（端末・アカウント・取り込み）に、いちばん先に夜0時の復習日を置き直す', (p) => {
    const s = read(p + '/index.html');
    expect(s).toContain('let SRS = lsGet(LSKEY);\nCC.alignDues(SRS);');
    expect(s).toMatch(/\n {2}for \(const k in remote\) \{ if \(CC\.takeRemote\(SRS\[k\], remote\[k\], UNDONE\[k\]\)\)[^\n]*\n {2}if \(changed && CC\.alignDues\(SRS\)\) changed = true;/);
    expect(s).toMatch(/\nsetupRecIn\("[a-z0-9]+-cards", \(\) => CC\.alignDues\(SRS\) \| /);
  });
});

describe('古文・漢文：Fの確認を共通テストの前に置き直す（applyFixMove）', () => {
  const s = read('kobun330/index.html');
  const pick = (re: RegExp) => re.exec(s)![0];
  type Rec = { due: number; iv: number; fx?: number; lapses?: number; [k: string]: unknown };
  type Card = { id: string; ss?: string[] };
  const setup = (cards: Card[], SRS: Record<string, Rec>) => {
    const env = {
      CC, DAY, startOfDay: CC.startOfDay, SRS, DECKS: [{ key: 'k330', cards }],
      sk: (c: Card) => c.id, sensesOf: (c: Card) => c.ss || [], senseKey: (c: Card, i: number) => c.id + '~s' + i,
    };
    const code = [
      pick(/const FIX_WINDOWS = .*;/),
      pick(/function fixDue\(id, now\)\{[\s\S]*?\n\}/),
      pick(/function applyFixMove\(now\)\{[\s\S]*?\n\}/),
      pick(/const moveRec = CC\.moveRec;/),
    ].join('\n');
    return new Function(...Object.keys(env), code + '\nreturn { applyFixMove, fixDue };')(...Object.values(env)) as {
      applyFixMove: (now: number) => boolean;
      fixDue: (id: string, now: number) => number;
    };
  };

  it('2/1〜2/20 に入っている、忘れたことのないFの記録を 1/4〜1/13 へ。意味ごとの記録も。2回目は何もしない', () => {
    const SRS: Record<string, Rec> = {
      a: { due: at(2, 10, 4), iv: 50, fx: 1, lapses: 0, last: at(12, 21, 20) },
      b: { due: at(2, 10, 4), iv: 50, fx: 1, lapses: 1 },        // 忘れたことがある：動かさない
      c: { due: at(2, 10, 4), iv: 50 },                          // F ではない：動かさない
      d: { due: at(1, 20, 4), iv: 30, fx: 1 },                    // 期間の外：動かさない
      'e~s0': { due: at(2, 3, 4), iv: 40, fx: 1 },
      'e~s1': { due: at(1, 2, 4), iv: 5 },
    };
    const before = JSON.parse(JSON.stringify(SRS));
    const { applyFixMove, fixDue } = setup([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e', ss: ['x', 'y'] }], SRS);
    const NOW = at(12, 25, 12);
    expect(applyFixMove(NOW)).toBe(true);
    const na = fixDue('a', NOW);
    expect(SRS.a.due).toBe(na);
    expect(new Date(na).getMonth()).toBe(0);
    expect(SRS.a.iv).toBe(50 + Math.round((na - at(2, 10, 4)) / DAY));
    expect(SRS.a.iv).toBeGreaterThanOrEqual(7);
    expect(SRS.a.last).toBe(before.a.last);
    expect(SRS['e~s0'].due).toBe(fixDue('e', NOW));
    expect(SRS.b).toEqual(before.b);
    expect(SRS.c).toEqual(before.c);
    expect(SRS.d).toEqual(before.d);
    expect(SRS['e~s1']).toEqual(before['e~s1']);
    expect(Object.keys(SRS).sort()).toEqual(Object.keys(before).sort());   // 記録は消さない
    expect(applyFixMove(NOW)).toBe(false);
  });

  it('1/4 の朝4時からあと（1月の期間が始まったら）は何もしない', () => {
    const SRS: Record<string, Rec> = { a: { due: at(2, 10, 4), iv: 50, fx: 1 } };
    const { applyFixMove } = setup([{ id: 'a' }], SRS);
    expect(applyFixMove(at(1, 4, 6))).toBe(false);
    expect(SRS.a.due).toBe(at(2, 10, 4));
  });

  it('ページを開いたとき・アカウントから読んだとき・取り込んだときに呼ぶ', () => {
    expect(s).toContain('  if (applyFixMove()) saveAll();');
    expect(s).toContain('  if (changed && applyFixMove()) changed = true;\n');
    expect(s).toContain('applyKbySplit() | applyFixMove() | applyLevelFix());');
  });
});

/* ===== 2026-12-25 にまとめた小さな処理（コードの点検の5）。前の4ページの書き方と同じ答えになることを確かめる ===== */
describe('cardCore：前は4ページに写しがあった小さな処理', () => {
  // 前のページの書き方（記録の行き先が変わると記録が読めなくなるので、同じ答えかを多くのキーで比べる）
  const oldShard = (k: string, n: number) => { let h = 2166136261; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % n; };
  it('shardOf：前のページと同じ行き先（16と4、いろいろなキー）。値も固定', () => {
    const keys = ['k330-001', 'k330-e001-1', 'kb-y05~s0', 'chiri-12-3', 'ichimon-日本史-1', 'take_after>je', '鉄緑 1〜4 No.1', '', 'a'.repeat(300)];
    for (let i = 0; i < 2000; i++) keys.push('c-' + i, 'k330-' + String(i).padStart(3, '0') + '~s' + (i % 5));
    for (const k of keys) for (const n of [16, 4]) expect(CC.shardOf(k, n)).toBe(oldShard(k, n));
    expect([CC.shardOf('k330-001', 16), CC.shardOf('kb-y05~s0', 16), CC.shardOf('chiri-12-3', 4), CC.shardOf('ichimon-日本史-1', 4)]).toEqual(
      [oldShard('k330-001', 16), oldShard('kb-y05~s0', 16), oldShard('chiri-12-3', 4), oldShard('ichimon-日本史-1', 4)],
    );
    expect(CC.shardOf('a', 16)).toBe(12);   // FNV-1a("a") = 0xe40c292c
  });

  it('moveRec：日を動かし、間隔も同じ日数だけ。1日より短くしない。ほかの項目はそのまま', () => {
    const due = new Date(2027, 0, 10, 4).getTime();
    const st = { ef: 2.5, iv: 10, reps: 3, due, lapses: 0, fx: 1, lv: 1 };
    expect(CC.moveRec(st, due + 3 * CC.DAY)).toEqual({ ...st, due: due + 3 * CC.DAY, iv: 13 });
    expect(CC.moveRec(st, due - 20 * CC.DAY).iv).toBe(1);
    expect(st.due).toBe(due);   // 元の記録は変えない
  });

  it('spreadWin・SPREAD_MIN_IV：前と同じ幅（4割前・1.5割後ろ、どちらも1日以上）', () => {
    expect(CC.SPREAD_MIN_IV).toBe(4);
    for (let iv = 1; iv <= 400; iv++) expect(CC.spreadWin(iv)).toEqual([Math.max(1, Math.round(iv * 0.4)), Math.max(1, Math.round(iv * 0.15))]);
  });

  it('goodIv：「できた」の次の間隔は前の間隔×易しさ、ただし前より1日以上（2026-12-28。易しさ1.5未満の1日のカードが毎日出続けていた）', () => {
    // 5回忘れると易しさは 2.5 − 0.2×5 が計算の誤差で 1.4999…（1 × 1.49… を四捨五入すると1日のままだった）
    let ef = 2.5;
    for (let i = 0; i < 5; i++) ef = Math.max(1.3, ef - 0.2);
    expect(ef).toBeLessThan(1.5);
    expect(Math.round(1 * ef)).toBe(1);
    expect(CC.goodIv(1, ef)).toBe(2);
    expect(CC.goodIv(1, 1.3)).toBe(2);
    expect(CC.goodIv(2, 1.3)).toBe(3);
    // 易しさで十分に伸びるときは前と同じ（3→8→20→50）
    expect([3, 8, 20].map((iv) => CC.goodIv(iv, 2.5))).toEqual([8, 20, 50]);
    expect(CC.goodIv(4, 1.3)).toBe(5);
    // 記録が欠けていても前より1日のばす
    expect(CC.goodIv(0, 2.5)).toBe(1);
    expect(CC.goodIv(5, NaN)).toBe(6);
    expect(CC.goodIv(undefined as unknown as number, 2.5)).toBe(1);
    // どの間隔・易しさでも、前の間隔より必ず長い
    for (let iv = 1; iv <= 400; iv++) for (const e of [1.3, 1.35, 1.4999999999999998, 1.5, 2, 2.5]) expect(CC.goodIv(iv, e)).toBeGreaterThan(iv);
  });

  it('earlySense：期限前でも一緒に評価する意味（間隔の4割・1日以上以内。今日評価した意味・定着済みにした意味は除く。2026-12-29）', () => {
    const now = at(12, 29, 16), today = CC.startOfDay(now), yest = now - DAY;
    const r = (due: number, iv: number, last = yest, fx?: number) => ({ due, iv, last, ...(fx ? { fx } : {}) });
    expect(CC.earlySense(r(today + DAY, 1), now)).toBe(true);        // 間隔1日：明日の分まで
    expect(CC.earlySense(r(today + 2 * DAY, 1), now)).toBe(false);
    expect(CC.earlySense(r(today + 2 * DAY, 5), now)).toBe(true);    // 間隔5日：2日先まで（5×0.4）
    expect(CC.earlySense(r(today + 3 * DAY, 5), now)).toBe(false);
    expect(CC.earlySense(r(today + 8 * DAY, 20), now)).toBe(true);   // 間隔20日：8日先まで
    expect(CC.earlySense(r(today + 9 * DAY, 20), now)).toBe(false);
    expect(CC.earlySense(r(today + DAY, 1, now - 3_600_000), now)).toBe(false);   // 今日もう評価した
    expect(CC.earlySense(r(today + DAY, 30, yest, 1), now)).toBe(false);          // 定着済みにした（本番前に確認）
    expect(CC.earlySense(null, now)).toBe(false);
    expect(CC.earlySense({ iv: 3 }, now)).toBe(false);
  });

  it('意味ごとの復習日がずれていても、一緒に評価すればそろっていき、カードの出る日が減る（2026-12-29）', () => {
    // 意味3つ、易しさ1.7・間隔1日・2回目から。前に別々の日に×をつけたので復習日が1日ずつずれている。期限が来たら全部✓
    const day0 = CC.startOfDay(at(12, 29, 16));
    const sim = (together: boolean) => {
      let ss = [0, 1, 2].map((d) => ({ ef: 1.7, iv: 1, reps: 2, due: day0 + d * DAY, last: 0 }));
      let shown = 0;
      for (let d = 0; d < 60; d++) {
        const now = day0 + d * DAY + 10 * 3_600_000;
        const due = ss.map((s) => s.due <= now);
        if (!due.some(Boolean)) continue;
        shown++;
        ss = ss.map((s, i) => {
          if (!due[i] && !(together && CC.earlySense(s, now))) return s;
          const iv = CC.goodIv(s.iv, s.ef);
          return { ...s, iv, reps: s.reps + 1, due: CC.startOfDay(now) + iv * DAY, last: now };
        });
      }
      return shown;
    };
    expect(sim(false)).toBe(17);
    expect(sim(true)).toBe(8);
  });

  it('fmtIv・esc・canon・pickRec', () => {
    expect([0, 1, 2, 30].map(CC.fmtIv)).toEqual(['10分後', '明日', '2日後', '30日後']);
    expect(CC.esc(`<a href="x">Tom's & "B"</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom&#39;s &amp; &quot;B&quot;&lt;/a&gt;');
    expect(CC.esc(12)).toBe('12');
    expect(CC.canon({ b: 1, a: { x: 2 } })).toBe(CC.canon({ a: { x: 2 }, b: 1 }));
    expect(CC.canon(null)).toBe('[]');
    const r = { ef: 2.5, iv: 3, reps: 2, due: 5, lapses: 0, first: 1, last: 2, g: 2, ms: 9 };
    expect(CC.pickRec(r)).toEqual({ ef: 2.5, iv: 3, reps: 2, due: 5, lapses: 0, first: 1, last: 2 });
    expect(CC.pickRec(null)).toBeNull();
  });
});
