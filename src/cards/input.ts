import { fixCard, gradeCard, gradeSenses, canUndo, undoLast } from './grade';
import { curCards } from './decks';
import { editLimits } from './limits';
import { hasAccount, isMyRecords, pullTab, pushFailed, pushRest, sendAll } from './records';
import { report, reportSoon } from './report';
import { checkDay, drawList, flip, render, setMode } from './screen';
import { backSense, judgeSense, passSense, toggleSense } from './senses';
import { state } from './state';
import { buildQueue } from './today';
import type { Grade } from './types';
import { dropView } from './view';

/** 押したとき・キー・画面を離れたとき・戻ったとき */

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const SENSE_ROW = '.sn[data-i]';
const inside = (e: Event, selector: string): HTMLElement | null => (e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null);

/* ---------- 押したとき ---------- */

/** 全カードで、前・次のカードへ */
function step(by: 1 | -1): void {
  const n = curCards().length;
  if (!n) return;
  state.allPos = (state.allPos + by + n) % n;
  render();
}

function wireButtons(): void {
  $('card').onclick = (e) => {
    const line = inside(e, SENSE_ROW);
    if (line) toggleSense(Number(line.dataset.i));
    else flip();
  };
  $('card').onkeydown = (e) => {
    if (e.key !== ' ') return;
    e.preventDefault();
    if (!inside(e, SENSE_ROW)) flip();   // 意味を押したあと（ボタンに合ったまま）のスペースでは、何もしない
  };
  $('grade').querySelectorAll<HTMLElement>('button[data-g]').forEach((b) => (b.onclick = () => gradeCard(Number(b.dataset.g) as Grade)));
  $('gsub').onclick = () => gradeSenses();
  $('gfix').onclick = fixCard;
  $('undo').onclick = undoLast;
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('mDue').onclick = () => setMode('due');
  $('mAll').onclick = () => setMode('all');
  $('mList').onclick = () => setMode('list');
  $('limBtn').onclick = () =>
    editLimits(() => {
      buildQueue();
      render();
    });
  const q = $('q') as HTMLInputElement;
  q.oninput = () => {
    state.listQ = q.value;
    drawList();
  };
}

/* ---------- キー ----------
   W＝答えを見る・隠す、A・S・D（1・2・3）＝できなかった・あやしい・できた、F＝定着済みにする。Enter＝1つ進む、Backspace・Delete＝1つ戻る。
   意味が2つ以上のカードの答えの面では、上から順に A・S・D で ×△✓（数字は、その番号の意味の印を変える）。→ は、全部つけたあとの「記録して次へ」。
   全カードでは、答えを隠しているとき A・D が前・次、← → はいつでも前・次。
   Ctrl などと一緒のとき（タブの切りかえなど）・入力欄・文字の変換中は何もしない。W・A・S・D・F・Enter・Backspace は、押しっぱなしでは続けない */

const LETTERS: Record<string, 'w' | 'a' | 's' | 'd' | 'f'> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyF: 'f' };
const GRADE_OF = { a: 0, s: 1, d: 2 } as const;
const MARK_OF = { a: 'x', s: 'h', d: 'ok' } as const;
const submit = () => gradeSenses();

function onDigit(n: number): void {
  if (!state.flipped) return;
  if (state.sense) toggleSense(n - 1);
  else if (n <= 3) gradeCard((n - 1) as Grade);
}
function onArrow(by: 1 | -1): void {
  if (state.flipped && state.sense) {
    if (by === 1 && state.sense.cur >= state.sense.ss.length) submit();
    if (by === 1) return;
  }
  if (state.mode === 'all') step(by);
}
/** Backspace・Delete：問題の面と終わった画面では前のカードの評価を取り消す。答えの面では、意味を1つ前へ・答えを隠す */
function onBack(e: KeyboardEvent): void {
  if (state.mode === 'list' || (!state.flipped && !canUndo())) return;
  e.preventDefault();
  if (e.repeat) return;
  if (!state.flipped) undoLast();
  else if (state.sense) backSense();
  else flip();
}
/** Enter：答えを出す → できた（意味が2つ以上なら、順に✓を付けて記録）。ボタンに合っていても、そのボタンは押さない。リンク・記録の欄では、ふだんの Enter */
function onEnter(e: KeyboardEvent): void {
  if (state.mode === 'list' || !$('card').querySelector('.fcans') || inside(e, 'a, #expBox, #recInBox')) return;
  e.preventDefault();
  if (e.repeat) return;
  if (!state.flipped) flip();
  else if (state.sense) passSense(submit);
  else gradeCard(2);
}
function onLetter(e: KeyboardEvent, k: 'w' | 'a' | 's' | 'd' | 'f'): void {
  if (state.mode === 'list') return;
  e.preventDefault();
  if (e.repeat) return;
  if (k === 'w') flip();
  else if (k === 'f') fixCard();
  else if (state.flipped) {
    if (state.sense) judgeSense(MARK_OF[k], submit);
    else gradeCard(GRADE_OF[k]);
  } else if (state.mode === 'all' && k !== 's') step(k === 'a' ? -1 : 1);
}
export function onKey(e: KeyboardEvent): void {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const t = e.target;
  if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (/^[1-9]$/.test(e.key)) onDigit(Number(e.key));
  else if (e.key === 'ArrowRight') onArrow(1);
  else if (e.key === 'ArrowLeft') onArrow(-1);
  else if (e.key === 'Backspace' || e.key === 'Delete') onBack(e);
  else if (e.key === 'Enter') onEnter(e);
  else if (LETTERS[e.code]) onLetter(e, LETTERS[e.code]);
}

/* ---------- 画面を離れたとき・戻ったとき ---------- */

const CHECK_DAY_MS = 30_000;

function wireWindow(): void {
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      pushRest();
      void report(true);
      return;
    }
    pushFailed();
    pullTab();   // ほかのタブの知らせ（storage）が来ない端末もあるので、戻ったときにも見る
    checkDay();
    reportSoon();
  });
  window.addEventListener('pagehide', () => {
    pushRest();
    void report(true);
  });
  window.addEventListener('online', pushRest);
  window.addEventListener('storage', (e) => {
    if (isMyRecords(e.key)) pullTab();
  });
  window.addEventListener('pageshow', checkDay);
  setInterval(() => {
    if (document.visibilityState === 'visible') checkDay();
  }, CHECK_DAY_MS);
  // 画面を触ったら、開き直す前の画面には戻さない
  document.addEventListener('pointerdown', dropView, true);
  document.addEventListener('keydown', dropView, true);
}

const LEAVE_MS = 2_000;

/**
 * 「ホームへ戻る」：まだアカウントに送っていない分を送ってから移る。ページを離れると送っている途中でも止まるので、前は、解いてすぐ戻ると、
 * 次にこのページを開くまで、最後の分がほかの端末とホームの「今日やること」に届かなかった（この端末には残る。2026-12-30）。
 * 送れなければ LEAVE_MS で移る。電波がないとき・別のタブで開くとき（このページは残る）は、待たない
 */
function wireHome(): void {
  const home = document.querySelector<HTMLAnchorElement>('a.home');
  if (!home) return;
  let sent = false;
  home.onclick = async (e) => {
    if (sent || e.ctrlKey || e.metaKey || e.shiftKey || !hasAccount() || !navigator.onLine) return;
    e.preventDefault();
    await Promise.race([Promise.all([sendAll(), report(true)]), new Promise((r) => setTimeout(r, LEAVE_MS))]);
    sent = true;
    home.click();
    sent = false;   // 戻ってきたときは、また送ってから
  };
}

export function wire(): void {
  wireButtons();
  wireWindow();
  wireHome();
}
