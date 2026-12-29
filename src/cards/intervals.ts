import { DAY, SPREAD_MIN_IV, fixDue, fixLast, goodIv, idHash, moveRec, spreadWin, startOfDay } from '../lib/cardCore';
import { SRS, page } from './state';
import type { Card, Grade, Rec } from './types';

/** 評価のあとの、次の復習の日と間隔 */

type MaybeRec = Rec | null | undefined;

const EF_START = 2.5, EF_MIN = 1.3;
const AGAIN_MS = 10 * 60_000;   // 「できなかった」は10分後

/* ---------- 1枚の間隔 ---------- */

/**
 * 評価したあとの記録（日ならしの前）。
 * できなかった＝10分後にもう一度。あやしい＝前の間隔の1.2倍（はじめは1日）。できた＝1日 → 3日 → 前の間隔×易しさ（前より必ず1日以上のばす）。
 * 易しさは、できなかったで 0.2・あやしいで 0.15 下がる。minIv は「できた」のときの、いちばん短い間隔
 */
export function schedule(prev: MaybeRec, g: Grade, now: number, minIv = 0): Rec {
  const r: Rec = { ef: EF_START, iv: 0, reps: 0, due: 0, lapses: 0, first: now, ...prev };
  if (g === 0) {
    r.reps = 0;
    r.iv = 0;
    r.ef = Math.max(EF_MIN, r.ef - 0.2);
    r.lapses++;
    r.due = now + AGAIN_MS;
  } else {
    if (g === 1) {
      r.iv = r.reps === 0 ? 1 : Math.max(1, Math.round(r.iv * 1.2));
      r.ef = Math.max(EF_MIN, r.ef - 0.15);
    } else {
      r.iv = Math.max(minIv, r.reps === 0 ? 1 : r.reps === 1 ? 3 : goodIv(r.iv, r.ef));
    }
    r.reps++;
    r.due = startOfDay(now) + r.iv * DAY;
  }
  r.last = now;
  r.g = g;
  return r;
}

/**
 * はじめて出たカードで「できた」：すぐ定着済みに数え、定着の日数だけあけて次の復習（本人の希望・2026-12-06）。
 * 「できなかった」「あやしい」と、2回目からは schedule のとおり
 */
export function firstSolid(c: Card, now: number): Rec {
  const iv = page.solidIv(c);
  return { ef: EF_START, iv, reps: 2, due: startOfDay(now) + iv * DAY, lapses: 0, first: now, last: now, g: 2 };
}

/** 評価したあとの記録。評価のボタンに出す次の復習の日も、これで決める */
export function gradeRec(c: Card, prev: MaybeRec, g: Grade, now: number): Rec {
  if (!prev && g === 2) return spreadRec(c, firstSolid(c, now), now);
  const solid = !!prev && prev.reps >= 2 && prev.iv >= page.solidIv(c);
  return spreadRec(c, schedule(prev, g, now, solid ? page.keepIv(c) : 0), now);
}

/**
 * 「定着済みにする」（F）を押したあとの記録。一度も忘れていないカードは、決まった期間（page.fixWindows）の中の、カードの id で決まる日にもう一度出す。
 * 忘れたことのあるカードは20日後。ただし、期間の中で押しても同じ期間に確認するページ（地理・一問一答の共通テスト前）では、その期間のうちに出す
 */
export function fixRec(c: Card, prev: MaybeRec, now: number): Rec {
  const today = startOfDay(now), solid = page.solidIv(c), lapses = prev?.lapses || 0;
  const later = lapses > 0 && !fixLast(now, page.fixWindows);
  const due = later ? today + Math.max(20, solid) * DAY : fixDue(c.id, now, page.fixWindows);
  const rec: Rec = {
    ef: prev?.ef || EF_START,
    iv: Math.max(solid, Math.round((due - today) / DAY)),
    reps: Math.max(2, (prev?.reps || 0) + 1),
    due,
    lapses,
    first: prev?.first || now,
    last: now,
    g: 2,
    fx: 1,
  };
  return later ? spreadRec(c, rec, now) : rec;
}

/* ---------- 日ならし（本人の希望・2026-12-14・12-15） ----------
   次の復習が4日以上先になるときだけ、予定日の4割前〜1割半後（それぞれ最低1日。7日後なら3日前〜1日後、20日後なら8日前〜3日後）のうち、
   同じ組（page.groupOf）で期限が来るカードがいちばん少ない日に置く。翌日・3日後の間隔は動かさない。
   早めに出す側を広くしているのは、予定より前に復習しても忘れにくくなるだけで損がないため。遅らせる側は忘れやすくなるので狭くしている */

/** 予定日 target の前後の、置ける日（明日から）のうち、枚数（load）がいちばん少ない日。同じなら予定日に近い日、さらに同じなら早い日。なければ target */
export function quietDay(target: number, iv: number, today: number, load: (day: number) => number): number {
  const [early, late] = spreadWin(iv);
  let best = target, least = Infinity;
  for (let i = -early; i <= late; i++) {
    const day = startOfDay(target + i * DAY + DAY / 2);
    if (day <= today) continue;
    const n = load(day), nearer = Math.abs(day - target) - Math.abs(best - target);
    if (n < least || (n === least && (nearer < 0 || (nearer === 0 && day < best)))) [best, least] = [day, n];
  }
  return best;
}

/** 置いた日までの日数にそろえた間隔。定着済みだった記録は、早めに置いても定着の日数を下回らない（定着済みが学習中に戻らないように） */
export const spreadIv = (c: Card, iv: number, days: number): number => (iv >= page.solidIv(c) ? Math.max(days, page.solidIv(c)) : days);

/** 評価した記録 rec の復習の日を、期限の少ない日に置く */
export function spreadRec(c: Card, rec: Rec, now: number): Rec {
  if (!(rec.iv >= SPREAD_MIN_IV)) return rec;
  const today = startOfDay(now), target = startOfDay(rec.due);
  const load = new Map<number, number>(), seen = new Set([page.recKey(c)]);   // 自分は数えない。2つのデッキにあるカードも1枚と数える
  for (const d of page.groupDecks(page.groupOf(c))) {
    for (const x of d.cards) {
      const key = page.recKey(x);
      if (x.id === c.id || seen.has(key)) continue;
      seen.add(key);
      const due = SRS[key]?.due;
      if (due) load.set(startOfDay(due), (load.get(startOfDay(due)) ?? 0) + 1);
    }
  }
  const day = quietDay(target, rec.iv, today, (d) => load.get(d) ?? 0);
  return day === target ? rec : { ...rec, due: day, iv: spreadIv(c, rec.iv, Math.round((day - today) / DAY)) };
}

/* ---------- 今の予定を1回だけならす ----------
   日ならしを付ける前（page.levelAt）に解いた記録のうち、間隔4日以上・「定着済みにする」でない・明日以降に来るものだけ。
   動かした記録には lv の印を付け、二度は動かさない */

const leveled = (c: Card, r: Rec, day: number): Rec => {
  const m = moveRec(r, day);
  return { ...m, iv: spreadIv(c, r.iv || 0, m.iv), lv: 1 };
};

/** 組 group の記録を1回ならす。動かした記録があれば true */
export function levelPass(group: string, now: number): boolean {
  const today = startOfDay(now), at = page.levelAt[group];
  const load = new Map<string, number>();   // 分けて数える組（英熟語の形式）と日 → 枚数
  const add = (key: string, day: number, n: number) => {
    const k = page.levelSplit(key) + '|' + day;
    load.set(k, (load.get(k) ?? 0) + n);
    return load.get(k) as number;
  };
  const items: { c: Card; key: string }[] = [], seen = new Set<string>();
  for (const d of page.groupDecks(group)) {
    for (const c of d.cards) {
      for (const key of page.levelKeys(c)) {
        if (seen.has(key)) continue;
        seen.add(key);
        const r = SRS[key];
        if (!r?.due) continue;
        const day = startOfDay(r.due);
        add(key, day, 1);
        if (!r.lv && !r.fx && r.iv >= SPREAD_MIN_IV && day > today && (r.last || 0) < at) items.push({ c, key });
      }
    }
  }
  items.sort((a, b) => idHash(a.key) - idHash(b.key) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));   // どの端末でも同じ順に
  let changed = false;
  for (const { c, key } of items) {
    const target = startOfDay(SRS[key].due);
    const day = quietDay(target, SRS[key].iv, today, (d) => add(key, d, 0) - (d === target ? 1 : 0));   // 自分は数えない
    if (day === target) continue;
    SRS[key] = leveled(c, SRS[key], day);
    if (key === c.id) {
      page.senses(c).forEach((_, i) => {   // 意味ごとの記録も、カードと同じ日に来るものは同じ日に
        const k = page.senseKey(c, i), s = SRS[k];
        if (s && !s.fx && s.due && startOfDay(s.due) === target) SRS[k] = leveled(c, s, day);
      });
    }
    add(key, target, -1);
    add(key, day, 1);
    changed = true;
  }
  return changed;
}

/** 今の予定をならす。1回動かすと空く日ができるので、動くカードがなくなるまで（多くて10回）くり返す。動かしたら true */
export function levelDues(now = Date.now()): boolean {
  let changed = false;
  for (const group of Object.keys(page.levelAt)) for (let n = 0; n < 10 && levelPass(group, now); n++) changed = true;
  return changed;
}
