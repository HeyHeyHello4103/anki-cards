import { restoreRecs, snapRecs } from '../lib/cardCore';
import { pool } from './decks';
import { fixRec, gradeRec } from './intervals';
import { saveAll, saveUndone } from './records';
import { drawUndo, flip, render } from './screen';
import { markOf, paintSense, pickSense, setMark, type Mark } from './senses';
import { SRS, UNDONE, page, state, type Mode } from './state';
import { curCard } from './today';
import type { Card, Grade, Rec, SenseCard } from './types';

/** 評価・定着済みにする・1つ戻る */

/* ---------- 評価 ---------- */

/** カードの記録に、はじめての評価と、定着済みのカードを復習した印を足す */
function withMarks(c: Card, prev: Rec | undefined, r: Rec, g: Grade): Rec {
  if (!prev) r.fg = g;   // はじめての評価。復習の上限のとき、できなかった・あやしいを先に出す
  if (page.solidMark) {
    if (prev && prev.iv >= page.solidIv(c)) r.sd = 1;
    else delete r.sd;
  }
  return r;
}

/** 保存して次のカードへ。again（×がある）なら、今日の復習では3枚あとにもう一度出す */
function goOn(c: Card, again: boolean): void {
  saveAll();
  if (state.mode === 'due') {
    if (again) state.queue.splice(Math.min(state.qpos + 4, state.queue.length), 0, c.id);
    state.qpos++;
  } else {
    // 評価すると定着度が変わって、絞り込みから外れることがある。外れたら、同じ位置に来たカードを出す
    const cs = pool(state.deckKey), i = cs.findIndex((x) => x.id === c.id);
    state.allPos = cs.length ? (i >= 0 ? i + 1 : state.allPos) % cs.length : 0;
  }
  render();
}

/** 答えが1つのカードの評価 */
export function gradeCard(g: Grade): void {
  const c = curCard();
  if (!c) return;
  undoPush(c, null);
  const key = page.recKey(c), prev = SRS[key];
  SRS[key] = withMarks(c, prev, gradeRec(c, prev, g, Date.now()), g);
  goOn(c, g === 0);
}

/**
 * 意味ごとの評価を記録する（印のない意味は✓。fix なら✓の意味は「定着済みにする」）。
 * カードの記録はそのまとめ：復習の日はいちばん早いもの、間隔などはいちばん小さいもの。評価は全部✓＝できた、一部×か△＝あやしい、全部×＝できなかった
 */
export function gradeSenses(fix = false): void {
  const s = state.sense, c = s?.c;
  if (!s || !c || s.done || c !== curCard()) return;
  s.done = true;
  undoPush(c, s);
  const now = Date.now(), key = page.recKey(c), prev = SRS[key];
  const given: Mark[] = [];
  s.ss.forEach((_, i) => {
    const k = page.senseKey(c, i), r = s.recs[i];
    if (!s.open[i]) {
      if (r) SRS[k] = { ...r };   // 評価しなかった意味も、引き継いだ記録を意味ごとの記録として残す
      return;
    }
    const m = markOf(s, i) || 'ok';
    given.push(m);
    SRS[k] = fix && m === 'ok' ? fixRec(c, r, now) : gradeRec(c, r, m === 'x' ? 0 : m === 'h' ? 1 : 2, now);
  });
  const missed = given.includes('x');
  const g: Grade = given.every((m) => m === 'ok') ? 2 : given.every((m) => m === 'x') ? 0 : 1;
  const all = s.ss.map((_, i) => SRS[page.senseKey(c, i)]).filter(Boolean);
  const least = (f: 'due' | 'iv' | 'ef' | 'reps') => Math.min(...all.map((r) => r[f]));
  const sum: Rec = {
    ...prev,
    due: least('due'), iv: least('iv'), ef: least('ef'), reps: least('reps'),
    lapses: (prev?.lapses || 0) + (missed ? 1 : 0),
    last: now, ms: now, g,
  };
  if (!prev) sum.first = now;
  SRS[key] = withMarks(c, prev, sum, g);
  goOn(c, missed);
}

/** 定着済みにする（F）：答えを出しているときだけ。意味が2つ以上のカードは✓の意味だけ */
export function fixCard(): void {
  const c = curCard();
  if (!c || !state.flipped) return;
  if (state.sense) {
    gradeSenses(true);
    return;
  }
  const key = page.recKey(c), prev = SRS[key];
  undoPush(c, null);
  SRS[key] = withMarks(c, prev, fixRec(c, prev, Date.now()), 2);
  goOn(c, false);
}

/* ---------- 1つ戻る（本人の希望・2026-12-25「押し間違えたとき用に一個前に戻る機能」） ----------
   直前の評価を取り消し、そのカードの答えの面に戻る。20回分。デッキか出し方（今日の復習・全カード）を変えたら戻れない */

interface Step {
  id: string;
  deckKey: string;
  mode: Mode;
  queue: string[];
  qpos: number;
  allPos: number;
  /** 評価する前の記録（なければ null） */
  recs: Record<string, Rec | null>;
  marks: Mark[] | null;
}
const steps: Step[] = [];
const MAX_STEPS = 20;

function undoPush(c: Card, s: SenseCard | null): void {
  const keys = [page.recKey(c), c.id, ...(s ? s.ss.map((_, i) => page.senseKey(c, i)) : [])];
  const { deckKey, mode, queue, qpos, allPos } = state;
  steps.push({ id: c.id, deckKey, mode, queue: queue.slice(), qpos, allPos, recs: snapRecs(SRS, [...new Set(keys)]) as Step['recs'], marks: s && s.ss.map((_, i) => markOf(s, i)) });
  if (steps.length > MAX_STEPS) steps.shift();
}
/** 戻れるか */
export function canUndo(): boolean {
  const u = steps[steps.length - 1];
  return !!u && u.deckKey === state.deckKey && u.mode === state.mode;
}
/** もう戻れないようにする（日が変わった・別の人の控えに入れかえたとき） */
export function clearUndo(): void {
  steps.length = 0;
}
export function undoLast(): void {
  const u = canUndo() ? steps.pop() : undefined;
  if (!u) {
    clearUndo();
    drawUndo();
    return;
  }
  if (restoreRecs(SRS, u.recs, UNDONE)) {
    saveUndone();
    saveAll();
  }
  if (state.mode === 'due') {
    state.queue = u.queue;
    state.qpos = u.qpos;
  } else {
    const i = pool(state.deckKey).findIndex((c) => c.id === u.id);
    state.allPos = i >= 0 ? i : u.allPos;
  }
  render();
  if (curCard()?.id !== u.id) return;
  flip();
  const s = state.sense;
  if (!s || !u.marks) return;
  u.marks.forEach((m, i) => {
    if (!m || !s.open[i]) return;
    setMark(s, i, m);
    paintSense(i);
  });
  pickSense(s.ss.length);
}
