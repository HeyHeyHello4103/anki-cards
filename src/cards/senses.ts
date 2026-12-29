import { esc, fmtIv, mdOf, pickRec } from '../lib/cardCore';
import { dueOf } from './decks';
import { gradeRec } from './intervals';
import { SRS, page, state } from './state';
import type { Card, Rec, SenseCard } from './types';

/**
 * 意味（答え）が2つ以上のカード（本人の希望・2026-12-03 鉄壁の英和、12-06 地理）。
 * 答えの面で1つずつ ✓×△ をつけ、記録も1つずつ持つ。カード自体の記録はそのまとめで（grade.ts の gradeSenses）、定着度・今日の復習などはカードの記録を使う。
 */

export type Mark = 'ok' | 'h' | 'x' | '';

/** 出すカードの状態を作る。意味が1つのカードは null */
export function senseCard(c: Card): SenseCard | null {
  const ss = page.senses(c);
  if (ss.length < 2) return null;
  const card = SRS[page.recKey(c)], now = Date.now();
  /* 意味ごとの記録は、カードの記録と同じ時刻のもの（ms）だけ使う。なければカードの記録を引き継ぐ（意味ごとに分ける前に解いたカード）。
     読みごとのカードを1枚にまとめたカード（mg）で、まだ解いていない読みは、はじめての答えとして出す */
  const split = !!card?.ms && card.ms === card.last;
  const recs = ss.map((_, i): Rec | null => (split && SRS[page.senseKey(c, i)]) || (split && c.mg ? null : (pickRec(card) as Rec | null)));
  /* 今日の復習では、期限の来た意味だけ評価する。どれも期限前のとき（×のあと数枚後にもう一度出たときなど）は、期限がいちばん近い意味だけ。
     定着済みにした意味まで付け直して、予定がずれないように（2026-12-09） */
  const nearest = Math.min(...recs.map(dueOf));
  const until = state.mode === 'due' ? Math.max(now, nearest) : Infinity;
  const open = recs.map((r) => dueOf(r) <= until);
  const next = (r: Rec | null, g: 0 | 1 | 2) => fmtIv(gradeRec(c, r, g, now).iv);
  const nx = recs.map((r, i): SenseCard['nx'][number] => (open[i] ? [next(r, 2), next(r, 0), next(r, 1)] : null));
  return { c, ss, recs, open, nx, ok: new Set(), h: new Set(), x: new Set(), cur: open.indexOf(true), done: false };
}

/* ---------- 印（✓・△・×） ---------- */

export const markOf = (s: SenseCard, i: number): Mark => (s.x.has(i) ? 'x' : s.h.has(i) ? 'h' : s.ok.has(i) ? 'ok' : '');
export function setMark(s: SenseCard, i: number, m: Mark): void {
  for (const set of [s.ok, s.h, s.x]) set.delete(i);
  if (m) s[m].add(i);
}
/** i より後ろの、評価する意味。なければ「記録して次へ」（ss.length） */
const nextOpen = (s: SenseCard, i: number): number => {
  const j = s.open.findIndex((o, n) => o && n > i);
  return j < 0 ? s.ss.length : j;
};

/** 答えの面の、意味ごとの行 */
export function senseHTML(s: SenseCard): string {
  const text = (i: number) => (page.senseText ? page.senseText(s, i) : '<span class="sx">' + esc(s.ss[i]) + '</span>');
  const line = (i: number) => {
    const nx = s.nx[i], due = s.recs[i]?.due;
    return nx
      ? '<button type="button" class="sn' + (i === s.cur ? ' cur' : '') + '" data-i="' + i + '" aria-pressed="false"><span class="mk" aria-hidden="true">○</span>' + text(i) +
          '<span class="sd nx">' + nx[0] + '</span>' + (i < 9 ? '<kbd class="kb">' + (i + 1) + '</kbd>' : '') + '</button>'
      : '<div class="sn off"><span class="mk" aria-hidden="true">－</span>' + text(i) + '<span class="sd">まだ復習日ではない' + (due ? '（' + mdOf(due) + '）' : '') + '</span></div>';
  };
  return '<div><p class="fclab">' + esc(page.senseLabel(s.c)) + '</p><div class="ss">' + s.ss.map((_, i) => line(i)).join('') + '</div></div>';
}

/* ---------- 印の付け方 ----------
   タップ・クリック・数字キー：✓→×→△→✓…の順に変わる（toggleSense）。
   キー：上から順に、D＝✓・S＝△・A＝×（judgeSense）。Enter＝付けていなければ✓にして次へ（passSense）、Backspace＝1つ前へ（backSense） */

const cardEl = () => document.getElementById('card') as HTMLElement;

/** 意味 i の行に、いまの印とその場合の次の復習を出す */
export function paintSense(i: number): void {
  const s = state.sense, b = cardEl().querySelector<HTMLElement>('.sn[data-i="' + i + '"]');
  if (!s || !b) return;
  const m = markOf(s, i), nx = s.nx[i];
  b.dataset.st = m;
  b.setAttribute('aria-pressed', String(m === 'x'));
  (b.querySelector('.mk') as HTMLElement).textContent = { x: '×', h: '△', ok: '✓', '': '○' }[m];
  if (nx) (b.querySelector('.nx') as HTMLElement).textContent = nx[m === 'x' ? 1 : m === 'h' ? 2 : 0];
}
/** 意味 i を選ぶ（ss.length なら「記録して次へ」） */
export function pickSense(i: number): void {
  const s = state.sense;
  if (!s) return;
  s.cur = i;
  cardEl().querySelectorAll<HTMLElement>('.sn[data-i]').forEach((b) => b.classList.toggle('cur', Number(b.dataset.i) === i));
  document.getElementById('gsub')?.classList.toggle('cur', i >= s.ss.length);
}
export function toggleSense(i: number): void {
  const s = state.sense;
  if (!s || s.done || !s.open[i]) return;
  const m = markOf(s, i);
  setMark(s, i, m === 'ok' ? 'x' : m === 'x' ? 'h' : 'ok');
  paintSense(i);
  pickSense(i);
}
/** 選んでいる意味に m を付けて、次の意味へ。もう全部つけたあとなら、✓ のときだけ submit */
export function judgeSense(m: 'ok' | 'h' | 'x', submit: () => void): void {
  const s = state.sense;
  if (!s || s.done || s.cur < 0) return;
  if (s.cur >= s.ss.length) {
    if (m === 'ok') submit();
    return;
  }
  setMark(s, s.cur, m);
  paintSense(s.cur);
  pickSense(nextOpen(s, s.cur));
}
/** 次の意味へ（印がなければ✓を付ける）。もう全部つけたあとなら submit */
export function passSense(submit: () => void): void {
  const s = state.sense;
  if (!s || s.done || s.cur < 0) return;
  if (s.cur >= s.ss.length) {
    submit();
    return;
  }
  if (!markOf(s, s.cur)) {
    setMark(s, s.cur, 'ok');
    paintSense(s.cur);
  }
  pickSense(nextOpen(s, s.cur));
}
/** 1つ前の意味へ（印は残す。いちばん上では何もしない） */
export function backSense(): void {
  const s = state.sense;
  if (!s || s.done) return;
  const before = s.open.map((o, i) => (o && i < s.cur ? i : -1)).filter((i) => i >= 0);
  if (before.length) pickSense(before[before.length - 1]);
}
