import { DAY_MS, DAY_START_HOUR, JST_OFFSET_MS, dayKey as studyDayKey, jstParts, jstTime, studyDayStart } from './dates';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）で共通の、日付と記録の小さな処理（docs/DESIGN.md「暗記カードのページの共通の処理」）。
 * 前は4ページがそれぞれ同じものを書いていた（2026-12-23 のコードの点検、本人「全部直して」）。
 *
 * - 1日の区切りは朝4時（勉強ホームの今日やること・まちがいカード・共通テスト過去問演習の今日やることと同じ。src/lib/dates.ts）。
 *   前のカードのページは夜0時で区切っていたので、夜0時〜4時に解いた分の数え方がホームと違っていた（2026-12-25 から朝4時）。
 * - 日付・区切りは、端末の時間帯にかかわらず日本時間で数える（2026-12-25。時間帯が世界標準時のタブレットで、
 *   今日の復習が13時まで出なかったため。src/lib/dates.ts）。
 * - 復習の日（記録の due）は、その日の朝4時の時刻にする。前の記録の due は夜0時なので、読んだときに同じ日の朝4時に置き直す（alignDues）。
 *   日付は変わらない。記録は消さない。
 *
 * ページの本体（<script id="app">。ふつうの script）は window.CardCore から使う（src/lib/cardCorePage.ts。ページの index.html で bridge.ts より前に読む）。
 * ここはテストでも読むので、読んだだけでは画面に触らない。
 */

export const DAY = DAY_MS;

/** t が属する学習日の始まり（朝4時）。前のページの startOfDay（夜0時）と入れかえた */
export const startOfDay = (t: number): number => studyDayStart(t);

/** t が属する学習日の YYYY-MM-DD（ホームへの「今日の残り」の知らせなどに使う） */
export const dayKey = (t: number): string => studyDayKey(t);

/** 復習日の「月/日」（日本時間） */
export const mdOf = (t: number): string => {
  const p = jstParts(t);
  return p.m + 1 + '/' + p.d;
};

/** 「12月26日」の形（日本時間） */
export const mdJa = (t: number): string => {
  const p = jstParts(t);
  return p.m + 1 + '月' + p.d + '日';
};

/**
 * 今日の分が終わったときの「次の復習は〜から」の日時（日本時間）。今日のうち（できなかったカードの10分後など）なら「今日 12:36」、
 * ほかは「12月26日」。前は今日でも「12月25日から」と出て、今日の日付なのにわかりにくかった（2026-12-25）。
 */
export const nextJa = (t: number, now: number): string => {
  if (startOfDay(t) !== startOfDay(now)) return mdJa(t);
  const p = jstParts(t);
  return '今日 ' + p.h + ':' + String(p.mi).padStart(2, '0');
};

/** 日本時間の日付と時刻（ページの決まった日付に使う。src/lib/dates.ts） */
export { jstParts, jstTime };

/**
 * 開き直しても続きから（2026-12-25）。画面に戻ったときの新しい版の読み込み直し（src/lib/pageVersion.ts）や、
 * スマホ・タブレットがしばらく使わないページを読み込み直したときに、デッキ・今日の復習/全カード/一覧・区分などの絞り込み・
 * 全カードの位置が消えて、いつも最初のデッキの今日の復習に戻っていた（利用者の報告）。
 * このタブの中だけ（sessionStorage）に覚えておき、同じ学習日のうちに開き直したら戻す。学習の記録には触らない。
 */
export function viewSave(key: string, v: Record<string, unknown>): void {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...v, day: dayKey(Date.now()) }));
  } catch {
    // 覚えておけなくても、この回は使える
  }
}

/** 覚えた画面（同じ学習日のものだけ）。なければ null */
export function viewLoad(key: string): Record<string, unknown> | null {
  try {
    const o: unknown = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!o || typeof o !== 'object' || (o as { day?: unknown }).day !== dayKey(Date.now())) return null;
    return o as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** カードの id から決まる数（置く日をどの端末でも同じにするため） */
export const idHash = (id: string): number => {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

/**
 * 「定着済みにする」の確認の期間：[月（1月が0）, 日, 日数, 期間の中で押したときに延ばす日数]。
 * 4つ目があれば、期間の中で押したカードも同じ期間のうち（押した翌日〜期間の終わりから延ばした日）に確認する。なければ次の期間に回す。
 */
export type FixWindow = readonly [number, number, number, number?];

/** 今が、期間の中で押しても同じ期間に確認する期間（4つ目のある期間）の中なら、その最後の日。違えば 0 */
export function fixLast(now: number, windows: readonly FixWindow[]): number {
  for (const [m, d, n, more] of windows) {
    const start = jstTime(jstParts(now).y, m, d, DAY_START_HOUR);
    if (more && now >= start && now < start + n * DAY) return start + (n - 1 + more) * DAY;
  }
  return 0;
}

/**
 * 「定着済みにする」（F）を押したカードの確認の日。windows のうち、now より後に始まるいちばん早い期間の中の、id で決まる日。
 * 期間の始まりは、その日の朝4時（学習日の始まり）。
 * 地理・一問一答は共通テストの前の1月4日〜13日だけで、期間の中で押すと次が1年後になっていた。押した翌日〜1月14日のどこかで1回出す（本人の決定・2026-12-29）。
 */
export function fixDue(id: string, now: number, windows: readonly FixWindow[]): number {
  const y = jstParts(now).y;
  const pick = (from: number, days: number) => startOfDay(from + (idHash(id) % days) * DAY + DAY / 2);
  const last = fixLast(now, windows);
  if (last) {
    const next = startOfDay(now) + DAY;
    return pick(next, Math.round((last - next) / DAY) + 1);
  }
  const starts: [number, number][] = [];
  for (const yy of [y, y + 1]) for (const [m, d, n] of windows) starts.push([jstTime(yy, m, d, DAY_START_HOUR), n]);
  starts.sort((a, b) => a[0] - b[0]);
  const [start, days] = starts.find(([s]) => now < s) ?? starts[starts.length - 1];
  return pick(start, days);
}

type Rec = { due?: number; iv?: number } | null | undefined;

/** 日本時間の夜0時ちょうどの時刻か（前のページが付けた復習の日） */
const atMidnight = (t: number): boolean => (t + JST_OFFSET_MS) % DAY_MS === 0;

/**
 * 記録の復習の日（due）を、今の区切り（日本時間の朝4時）にそろえる。何度呼んでも同じ（そろえた記録は変わらない）。
 * 記録は消さず、due のほかは変えない。変えた記録があれば true（保存とアカウントへの送り直しに使う）。
 *
 * 1. 前のページ（夜0時区切り）が付けた日本時間の夜0時は、同じ日の朝4時にする（日付は変わらない）。
 * 2. 日単位の復習（間隔1日以上）なのに朝4時でない due は、その学習日の朝4時に早める（同じ学習日の中で、遅くはしない）。
 *    時間帯が日本時間でない端末が付けた日（世界標準時の夜0時＝日本の9時、朝4時＝日本の13時など）を直すため（2026-12-25）。
 *    「できなかった」の10分後（間隔0）は日の区切りでないのでそのまま。
 */
export function alignDues(srs: Record<string, Rec>): boolean {
  let changed = false;
  for (const k in srs) {
    const st = srs[k];
    if (!st || typeof st.due !== 'number' || !st.due) continue;
    let due = st.due;
    if (atMidnight(due)) due += DAY_START_HOUR * 3_600_000;
    else if (typeof st.iv === 'number' && st.iv >= 1) due = startOfDay(due);
    if (due === st.due) continue;
    srs[k] = { ...st, due };
    changed = true;
  }
  return changed;
}

/* ===== 4ページで同じ文字だった小さな処理（2026-12-25 にここへまとめた。コードの点検の5） =====
   ページの中では前と同じ名前で使う（例：const fmtIv = CC.fmtIv;）。ほかの同じ写しは tests/card-pages-same.test.ts が同じ文字かを確かめる。 */

/** 次の復習までの表示（0＝10分後、1＝明日、ほかは n日後） */
export const fmtIv = (iv: number): string => (iv === 0 ? '10分後' : iv === 1 ? '明日' : iv + '日後');

/** 間隔の長さの表示（10分・1日・n日）。「前回の間隔」と一覧の「間隔」に使う（前は「前回の間隔 明日」「7日後」と出ていた。2026-12-29） */
export const ivLen = (iv: number): string => (iv === 0 ? '10分' : iv + '日');

/**
 * 「できた」の次の間隔（2回目から。1回目は1日・2回目は3日で、ここは使わない）：前の間隔 × 易しさ。ただし前の間隔より必ず1日以上のばす（2026-12-28）。
 * 易しさは「できなかった」のたびに 0.2、「あやしい」のたびに 0.15 下がり（下限 1.3）、「できた」では戻らない。
 * 何度も忘れたカードは易しさが 1.5 を下回り（5回忘れると 2.5 − 0.2×5 が計算の誤差で 1.4999…）、間隔1日のカードは 1 × 1.49… を四捨五入して1日のまま、
 * 「できた」を押しても毎日出続けていた（本人の報告「これ昨日丸にしたはずだけどなんかバグってないか」。精選漢文 重要語「已」、忘れた回数5）。
 * 記録が欠けていて計算できないとき（易しさがないなど）も、前の間隔より1日のばす。
 */
export const goodIv = (iv: number, ef: number): number => {
  const v = iv || 0, m = Math.round(v * ef);
  return m > v ? m : v + 1;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML に入れる文字の置き換え。前は英語・古文漢文のページだけ ' を置き換えていなかった（2026-12-25 から4ページとも置き換える。見た目は同じ） */
export const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

/**
 * 日ならし（docs/DESIGN.md）：間隔がこの日数以上の復習だけ、前後に散らす。
 * 散らす幅は、間隔の4割だけ前・1.5割だけ後ろ（どちらも1日以上）。
 */
export const SPREAD_MIN_IV = 4;
export const SPREAD_EARLY = 0.4;
export const SPREAD_LATE = 0.15;
export const spreadWin = (iv: number): [number, number] => [Math.max(1, Math.round(iv * SPREAD_EARLY)), Math.max(1, Math.round(iv * SPREAD_LATE))];

type SrsRec = { ef?: number; iv?: number; reps?: number; due: number; lapses?: number; first?: number; last?: number; [k: string]: unknown };

/** 記録の復習の日を due に動かす（間隔も同じ日数だけのばす・縮める。1日より短くはしない）。ほかの項目はそのまま */
export function moveRec<T extends SrsRec>(st: T, due: number): T {
  return Object.assign({}, st, { due, iv: Math.max(1, (st.iv || 0) + Math.round((due - startOfDay(st.due)) / DAY)) });
}

/**
 * 記録を n 個の文書に分けて保存するときの、記録のキーの行き先（FNV-1a）。
 * 行き先が変わると記録が読めなくなるので、この計算は変えない（tests/card-core.test.ts で値を固定している）。
 */
export function shardOf(k: string, n: number): number {
  let h = 2166136261;
  for (let i = 0; i < k.length; i++) {
    h ^= k.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % n;
}

/** 記録の中身を、項目の順に関係なく比べられる文字にする（送り直しが要るかの判定に使う） */
export const canon = (r: Record<string, unknown> | null | undefined): string =>
  JSON.stringify(Object.keys(r || {}).sort().map((k) => [k, (r as Record<string, unknown>)[k]]));

/** 間隔の計算に使う項目だけを写す（記録の引き継ぎに使う） */
export const pickRec = (r: SrsRec | null | undefined) =>
  r ? { ef: r.ef, iv: r.iv, reps: r.reps, due: r.due, lapses: r.lapses, first: r.first, last: r.last } : null;

/* ===== 1つ戻る（2026-12-25。利用者の要望「押し間違えて定着済みにしてしまうことがある」。docs/DESIGN.md） =====
   直前の評価を取り消すと、記録は評価する前のものに戻る（はじめてのカードは記録を消して未学習に）。
   記録は「last が新しいほうを残す」で端末とアカウントをそろえているので、戻した記録（last が古い・記録がない）は、
   アカウントに送ってあった取り消し前の記録に負けてしまう。そこで、取り消した記録の last をキーごとに端末に覚えておき（Undone）、
   その時刻までの記録はアカウントから来ても取り込まない（takeRemote）。取り込まなかった文書はこの端末の記録で書き直す（dirtyShards）。 */

/** 1つ戻るで取り消した記録の覚え（記録のキー → 取り消した記録の last） */
export type Undone = Record<string, number>;

type LastRec = { last?: number } | null | undefined;

/**
 * アカウントの記録 remote を、この端末の記録 local の代わりに取り込むか。
 * last が新しいほう（前からの決め方）。ただし1つ戻るで取り消した記録（last が undoneAt まで）は取り込まない。
 */
export function takeRemote(local: LastRec, remote: LastRec, undoneAt?: number): boolean {
  const t = (remote && remote.last) || 0;
  if (undoneAt && t <= undoneAt) return false;
  return !local || t > ((local && local.last) || 0);
}

/** 評価する前の記録を写しておく（記録がなければ null） */
export function snapRecs(srs: Record<string, LastRec>, keys: readonly string[]): Record<string, LastRec> {
  const o: Record<string, LastRec> = {};
  for (const k of keys) o[k] = srs[k] ? { ...srs[k] } : null;
  return o;
}

/**
 * 写しておいた記録に戻す（null なら記録を消す）。そのあとに付けた記録の last を undone に覚える（大きいほう）。
 * 写したときと同じ記録（そのあと変えていない）はそのまま。変えた記録があれば true
 */
export function restoreRecs(srs: Record<string, LastRec>, snap: Record<string, LastRec>, undone: Undone): boolean {
  let changed = false;
  for (const k in snap) {
    const cur = srs[k], prev = snap[k];
    if (canon(cur as Record<string, unknown>) === canon(prev as Record<string, unknown>) && !!cur === !!prev) continue;
    if (cur && cur.last) undone[k] = Math.max(undone[k] || 0, cur.last);
    if (prev) srs[k] = { ...prev };
    else delete srs[k];
    changed = true;
  }
  return changed;
}

/** 取り消しの覚えのうち、もう要らないもの（そのあと解き直して新しい記録になった・30日たった）を消す。消したら true */
export function pruneUndone(undone: Undone, srs: Record<string, LastRec>, now: number): boolean {
  let changed = false;
  for (const k in undone) {
    const st = srs[k];
    if ((st && (st.last || 0) > undone[k]) || undone[k] < now - 30 * DAY) {
      delete undone[k];
      changed = true;
    }
  }
  return changed;
}
