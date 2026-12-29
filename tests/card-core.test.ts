import { describe, expect, it } from 'vitest';
import * as CC from '../src/lib/cardCore';

// 暗記カードのページで共通の処理（src/lib/cardCore.ts）。1日の区切りを朝4時に（2026-12-25、コードの点検。本人「全部直して」「みんなのデータとか消さないように」）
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
      z: { due: 0, iv: 3 },
      y: { iv: 3 },                                   // 復習の日がない・違う形の記録には触らない
      x: { due: '1/10' as never, iv: 3 },
    };
    expect(CC.alignDues(srs)).toBe(true);
    expect(srs.a).toEqual({ due: at(1, 10, 4), iv: 20, last: at(12, 20, 21), fx: 1 });
    expect(srs.b!.due).toBe(at(12, 26, 4));
    expect(srs.c!.due).toBe(at(12, 25, 21, 10));
    expect(srs.d!.due).toBe(0);
    expect(srs.e).toBeNull();
    expect(srs['s~s1']!.due).toBe(at(2, 3, 4));
    expect(Object.keys(srs)).toEqual(['a', 'b', 'c', 'd', 'e', 's~s1', 'z', 'y', 'x']);   // 記録は消さない
    expect([srs.z, srs.y, srs.x]).toEqual([{ due: 0, iv: 3 }, { iv: 3 }, { due: '1/10', iv: 3 }]);
    expect(CC.alignDues(srs)).toBe(false);
  });

  it('日単位の復習（間隔1日から）が朝4時でなければ、同じ学習日の朝4時に早める。10分後（間隔0）はそのまま', () => {
    const srs = { a: { due: at(1, 10, 9), iv: 1 }, b: { due: at(1, 10, 13), iv: 5 }, c: { due: at(1, 10, 9), iv: 0 }, d: { due: at(1, 10, 3), iv: 1 }, e: { due: at(1, 10, 9) } };
    expect(CC.alignDues(srs)).toBe(true);
    expect(Object.values(srs).map((r) => r.due)).toEqual([at(1, 10, 4), at(1, 10, 4), at(1, 10, 9), at(1, 9, 4), at(1, 10, 9)]);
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

describe('「定着済みにする」：地理・一問一答は 1/4〜1/13 に押しても 1/14 までにもう一度出す（2026-12-29 本人の決定。fixDue・fixLast）', () => {
  const W: CC.FixWindow[] = [[0, 4, 10, 1]];
  const md = CC.jstParts;
  /** 日本時間の時刻（m は1が1月） */
  const jst = (y: number, m: number, d: number, h = 12, mi = 0) => CC.jstTime(y, m - 1, d, h, mi);
  const ids = Array.from({ length: 200 }, (_, i) => 'c-' + i);

  it('1/3 まで（1/4 の朝4時より前）に押した分は 1/4〜1/13', () => {
    for (const now of [jst(2026, 12, 30), jst(2027, 1, 3, 23), jst(2027, 1, 4, 3, 59)])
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
          const p = md(CC.fixDue(id, jst(2027, 1, d, h), W));
          expect([p.y, p.m, p.h]).toEqual([2027, 0, 4]);
          expect(p.d).toBeGreaterThan(d);
          expect(p.d).toBeLessThanOrEqual(14);
          seen.add(p.d);
        }
      expect(seen.size).toBe(14 - d);
    }
    // 1/14 の夜0時〜4時はまだ 1/13（学習日）
    for (const id of ids) expect(md(CC.fixDue(id, jst(2027, 1, 14, 2), W)).d).toBe(14);
  });

  it('期間が終わってからは、前と同じく次の年', () => {
    for (const id of ids) expect(md(CC.fixDue(id, jst(2027, 1, 14, 4), W)).y).toBe(2028);
  });

  it('期間を書く順は関係ない', () => {
    for (const id of ids) expect(CC.fixDue(id, jst(2027, 1, 15), [[5, 1, 5], [1, 1, 20]])).toBe(CC.fixDue(id, jst(2027, 1, 15), [[1, 1, 20], [5, 1, 5]]));
    expect(md(CC.fixDue(ids[0], jst(2027, 1, 15), [[5, 1, 5], [1, 1, 20]])).m).toBe(1);
  });

  it('4つ目のない期間（英語・古文漢文）は前と同じ', () => {
    const K: CC.FixWindow[] = [[0, 4, 10], [1, 1, 20]];
    for (const id of ids) expect(md(CC.fixDue(id, jst(2027, 1, 5), K)).m).toBe(1);
    expect(CC.fixLast(jst(2027, 1, 5), K)).toBe(0);
    expect(CC.jstParts(CC.fixLast(jst(2027, 1, 5), W)).d).toBe(14);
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

  it('idHash：前のページと同じ数（変わると、日ならしと確認の日が端末や版で食い違う）', () => {
    expect(['', 'a-0', 'chiri-タイ-農業', '😀a', 'tetsu-1234'].map(CC.idHash)).toEqual([0, 94660, 2834401425, 1716164, 3488885578]);
  });
  it('moveRec：日を動かし、間隔も同じ日数だけ。1日より短くしない。ほかの項目はそのまま', () => {
    const due = new Date(2027, 0, 10, 4).getTime();
    const st = { ef: 2.5, iv: 10, reps: 3, due, lapses: 0, fx: 1, lv: 1 };
    expect(CC.moveRec(st, due + 3 * CC.DAY)).toEqual({ ...st, due: due + 3 * CC.DAY, iv: 13 });
    expect(CC.moveRec(st, due - 20 * CC.DAY).iv).toBe(1);
    expect(st.due).toBe(due);   // 元の記録は変えない
    expect(CC.moveRec({ due }, due + 2 * CC.DAY)).toEqual({ due: due + 2 * CC.DAY, iv: 2 });   // 間隔のない記録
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

  it('fmtIv・ivLen・esc・canon・pickRec', () => {
    expect([0, 1, 2, 30].map(CC.fmtIv)).toEqual(['10分後', '明日', '2日後', '30日後']);
    expect([0, 1, 7].map(CC.ivLen)).toEqual(['10分', '1日', '7日']);
    expect(CC.esc(`<a href="x">Tom's & "B"</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom&#39;s &amp; &quot;B&quot;&lt;/a&gt;');
    expect(CC.esc(12)).toBe('12');
    expect(CC.canon({ b: 1, a: { x: 2 } })).toBe(CC.canon({ a: { x: 2 }, b: 1 }));
    expect(CC.canon(null)).toBe('[]');
    const r = { ef: 2.5, iv: 3, reps: 2, due: 5, lapses: 0, first: 1, last: 2, g: 2, ms: 9 };
    expect(CC.pickRec(r)).toEqual({ ef: 2.5, iv: 3, reps: 2, due: 5, lapses: 0, first: 1, last: 2 });
    expect(CC.pickRec(null)).toBeNull();
  });
});
