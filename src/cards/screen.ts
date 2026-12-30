import { esc, fmtIv, ivLen, nextJa } from '../lib/cardCore';
import { newOf, nowHtml, pickText, revTotal } from '../lib/cardLimits';
import { drawFilterRows } from '../lib/cardFilters';
import { slideDecks } from '../lib/deckSlide';
import { STAGES, STAGE_NAME, curCards, curDeck, deckTitle, dueAt, dueOf, impPool, progressOf, recOf, secPool, secsOf, stageOf } from './decks';
import { canUndo, clearUndo } from './grade';
import { gradeRec } from './intervals';
import { limDeck, limSecs, newToday, revToday } from './limits';
import { pushRest } from './records';
import { reportSoon } from './report';
import { senseCard, senseHTML } from './senses';
import { IMP, SEC, STA, page, state, type Mode } from './state';
import { buildQueue, curCard, dayChanged, dueInfo, leftIds, restIds } from './today';
import type { Card, Deck, DeckRow, Face, Grade, SenseCard, WaitingDeck } from './types';
import { keepView } from './view';

/** 画面を作る（上のデッキの列・絞り込み・進み具合・カード・一覧） */

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const GRADES: readonly Grade[] = [0, 1, 2];

/* ---------- 上のデッキの列 ---------- */

const isWaiting = (d: Deck | WaitingDeck): d is WaitingDeck => 'wait' in d;

/** デッキのボタン：名前・全体の枚数と解いた割合・今日の残り（絞り込みにかかわらずデッキ全体） */
function deckButton(d: Deck | WaitingDeck): HTMLElement {
  const b = document.createElement('button');
  b.className = 'deck';
  const line = (cls: string, html: string) => '<span class="' + cls + '">' + html + '</span>';
  if (isWaiting(d)) {
    b.disabled = true;
    b.innerHTML = line('dn', esc(d.wait)) + line('dc', d.bad ? '読み込み失敗' : '読み込み中…');
    return b;
  }
  const left = leftIds(d.key, true).length;
  b.setAttribute('aria-pressed', String(d.key === state.deckKey));
  b.innerHTML = line('dn', esc(deckTitle(d.key))) + line('dc', '全' + d.cards.length + '枚　' + progressOf(d.cards).pct + '%') + line('dc', left ? '今日 <b>' + left + '</b>' : '&nbsp;');
  b.onclick = () => {
    state.deckKey = d.key;
    restart();
  };
  return b;
}
function deckRow({ label, items, note }: DeckRow): HTMLElement {
  const g = document.createElement('div');
  g.innerHTML = '<p class="dglab">' + esc(label) + '</p>';
  if (items.length) {
    const grid = document.createElement('div');
    grid.className = 'decks';
    grid.append(...items.map(deckButton));
    g.append(grid);
  }
  if (note) {
    const p = document.createElement('p');
    p.className = 'dload';
    p.textContent = note;
    g.append(p);
  }
  return g;
}
export function drawDecks(): void {
  const box = $('decks');
  box.replaceChildren(...page.rows().filter((r) => r.items.length || r.note).map(deckRow));
  slideDecks(box);   // 同じ幅のボタンを横にスライド（src/lib/deckSlide.ts）
}

/* ---------- 絞り込み・上限・進み具合 ---------- */

/** デッキ・絞り込みを変えたあと：はじめのカードから */
export function restart(): void {
  state.allPos = 0;
  buildQueue();
  render();
}

function drawFilters(): void {
  const dk = state.deckKey, all = curDeck()?.cards ?? [], byImp = page.byImp(dk), form = page.form(dk);
  const pick = (into: Record<string, string[]>) => (v: string[]) => {
    into[dk] = v;
    restart();
  };
  drawFilterRows($('filters'), {
    title: deckTitle(dk),
    form: form && {
      cz: form.cz,
      onPick: (cz) => {
        form.onPick(cz);
        restart();
      },
    },
    sec: byImp ? null : { cards: all, of: (c: Card) => c.sec, values: SEC[dk], onPick: pick(SEC) },
    imp: all.some((c) => page.impOf(c)) ? { cards: secPool(dk), of: page.impOf, items: page.imps, values: IMP[dk], onPick: pick(IMP) } : null,
    sta: { cards: impPool(dk), of: stageOf, items: STAGES, values: STA[dk], onPick: pick(STA) },
  });
  drawLimNow();
}

/** 「上限設定」の横：今日の新規・復習の枚数（デッキ全体）と上限 */
export function drawLimNow(): void {
  const dk = state.deckKey, d = limDeck(dk);
  $('limNow').innerHTML = nowHtml({ newDone: newToday(dk), newLim: newOf(d), revDone: revToday(dk), revLim: revTotal(d, limSecs(dk)) });
}

/** 絞り込みの名前（「#1〜#10・重要度A の」など。絞っていなければ空） */
function filterText(): string {
  const dk = state.deckKey, imp = IMP[dk] ?? [];
  return [pickText(secsOf(dk), '区分'), imp.length ? '重要度' + imp.join('・') : '', pickText((STA[dk] ?? []).map((k) => STAGE_NAME[k]), '定着度')].filter(Boolean).join('・');
}

/** 絞り込んだカードの進み具合と、今日の分 */
function drawProgress(cs: Card[]): void {
  const box = $('prog');
  box.hidden = !cs.length || state.mode === 'list';
  if (box.hidden) return;
  const rest = new Set(restIds()), left = rest.size;
  const p = progressOf(cs, rest), today = p.doneToday + left, name = filterText();
  const bar = (cls: string, n: number, style: string) => (n ? '<span class="' + cls + '" style="' + style + '"></span>' : '');
  const width = (n: number) => 'width:' + (n / p.total) * 100 + '%';
  const legend = (cls: string, text: string, n: number) => '<span><i class="' + cls + '"></i>' + text + ' ' + n + '</span>';
  box.innerHTML =
    '<div class="prow"><span class="plab">' + (name ? esc(name) + ' の' : '') + '解いたカード</span>' +
      '<span class="pbig">' + p.pct + '%</span><span class="psub">' + p.seen + ' / ' + p.total + '枚</span>' +
      '<span class="pright">定着 <b>' + p.solidPct + '%</b></span></div>' +
    '<div class="ptrack" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p.pct + '" aria-label="解いたカードの割合">' +
      bar('s-solid', p.solid, width(p.solid)) + bar('s-learn', p.learn, width(p.learn)) + bar('s-none', p.none, 'flex:1') + '</div>' +
    '<div class="plegend">' + legend('s-solid', '定着', p.solid) + legend('s-learn', '学習中', p.learn) + legend('s-none', 'まだ解いていない', p.none) + '</div>' +
    '<div class="ptoday' + (left ? '' : ' done') + '"><span>今日の分</span>' +
      '<span class="ttrack"><span style="width:' + (today ? Math.round((p.doneToday / today) * 100) : 100) + '%"></span></span>' +
      '<span>' + (left ? '<b>' + p.doneToday + '</b> / ' + today + '枚' : '<b>完了</b>') + '</span></div>';
}

/** いちばん下：期限切れ・忘れた枚数 */
function drawStats(cs: Card[]): void {
  const now = Date.now(), recs = cs.map(recOf).filter((r) => !!r);
  const count = (label: string, n: number) => '<span>' + label + ' <b>' + n + '</b></span>';
  $('stats').innerHTML = state.mode === 'list' ? '' :
    count('期限切れ', recs.filter((r) => dueOf(r) <= now).length) +
    count('一度でも忘れた', recs.filter((r) => r.lapses >= 1).length) +
    count('苦手（2回以上忘れた）', recs.filter((r) => r.lapses >= 2).length);
}

function drawModes(): void {
  const buttons: [string, Mode][] = [['mDue', 'due'], ['mAll', 'all'], ['mList', 'list']];
  for (const [id, mode] of buttons) $(id).setAttribute('aria-pressed', String(state.mode === mode));
  if (page.searchHint) ($('q') as HTMLInputElement).placeholder = page.searchHint(state.deckKey);
}

/** 「1つ戻る」のボタン。問題の面と終わった画面だけに出す（一覧では評価しないので、戻れるものもない） */
export function drawUndo(): void {
  $('undo').hidden = state.flipped || !canUndo();
}

/* ---------- 画面の全体 ---------- */

/** カードの場所に、カードの代わりの文を出す */
function say(html: string): void {
  $('card').innerHTML = '<div class="empty">' + html + '</div>';
  $('count').textContent = '';
}
/** デッキを1つも読み込めなかったとき */
export function drawFailed(): void {
  drawDecks();
  say('カードを読み込めませんでした。ページを開き直してください。');
}
/** 画面を作り直す（答えは隠す） */
export function render(): void {
  const card = $('card'), list = $('list'), count = $('count');
  if (!state.ready) {
    say('記録を読み込んでいます…');
    return;
  }
  newDay();
  state.sense = null;
  state.flipped = false;
  $('grade').hidden = true;
  drawDecks();
  const deck = curDeck();
  if (!deck) return;
  const cs = curCards(), listing = state.mode === 'list' && cs.length > 0;
  if (state.mode === 'all') state.allPos = cs.length && (state.allPos + cs.length) % cs.length;   // 最後の次は、はじめ。枚数が減って位置がはみ出たときも
  keepView();
  drawModes();
  drawFilters();
  drawProgress(cs);
  drawStats(cs);
  drawUndo();
  $('nav').hidden = !(state.mode === 'all' && cs.length);
  card.hidden = listing;
  list.hidden = !listing;
  $('lsearch').hidden = !listing;
  if (listing) {
    drawList();
    return;
  }
  const c = curCard();
  if (!cs.length) {
    say(deck.cards.length ? 'この条件に合うカードはありません。' : 'まだカードがありません。' + page.emptyNote);
  } else if (c) {
    drawCard(c);
    count.textContent = state.mode === 'due' ? '残り' + (state.queue.length - state.qpos) + '枚' : state.allPos + 1 + ' / ' + cs.length;
  } else {
    pushRest();   // 今日の分を終えたら、枚数に届いていなくても、すぐアカウントへ送る
    say(doneText(cs));
  }
}
/** 今の画面を作り直す。答えを出しているとき・一覧を見ているときは、上のデッキの列だけ */
export function refresh(): void {
  if (state.flipped || state.mode === 'list') {
    drawDecks();
    return;
  }
  buildQueue();
  render();
}

/** 今日の分が終わった画面の文 */
function doneText(cs: Card[]): string {
  const now = Date.now(), held = dueInfo(state.deckKey).held;
  const next = Math.min(...cs.map(dueAt).filter((t) => t > now));
  const left = cs.filter((c) => !recOf(c)).length;
  return (held
    ? '今日の復習は上限に届きました。<br>残りの復習' + held + '枚は明日以降に回します（「上限設定」で変えられます）。'
    : 'このデッキの今日の復習は終わりました。' + (next < Infinity ? '<br>次の復習は ' + nextJa(next, now) + 'から。' : '')) +
    (left ? '<br>未学習があと' + left + '枚あります（「上限設定」で増やせます）。' : '');
}

/* ---------- カード ---------- */

/** カードの面（表）を出す */
function drawCard(c: Card): void {
  const r = recOf(c), now = Date.now(), sense = (state.sense = senseCard(c));
  const status = r ? '前回の間隔 ' + ivLen(r.iv) + (r.lapses ? '　忘れた回数 ' + r.lapses : '') : '新規';
  $('card').innerHTML = faceHTML(page.face(c, sense), status);
  const next = (g: Grade) => fmtIv(gradeRec(c, r, g, now).iv);
  for (const g of GRADES) $('g' + g).textContent = (!r && g === 2 ? '定着済み・' : '') + next(g);
  $('grade').classList.toggle('multi', !!sense);
  $('grade').querySelectorAll<HTMLElement>('button[data-g]').forEach((b) => (b.hidden = !!sense));
  const submit = $('gsub');
  submit.hidden = !sense;
  submit.classList.remove('cur');
  (submit.querySelector('small') as HTMLElement).textContent = sense && !r
    ? '○は定着済み（' + fmtIv(page.solidIv(c)) + '）・△は' + next(1) + '・×は10分後に出ます'
    : '×にした' + page.partName(c) + 'だけ早めにもう一度出ます';
}
const faceHTML = (f: Face, status: string): string =>
  '<p class="fcid">' + f.left + '<span class="st">' + status + '</span></p>' + f.front + '<div class="fcans" hidden>' + f.ans.join('') + '</div><p class="fchint"></p>';

/** マウスとキーボードのあるパソコンか */
const hasKeys = (): boolean => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const SENSE_HINT = {
  keys: '上から順に、わかったらD・あやしいならS・出てこなかったらA（Backspaceで戻る）。全部つけたらEnterで次へ',
  touch: 'タップで✓→×→△と変わります。つけたら下で記録',
};

/** 答えを出す・隠す */
export function flip(): void {
  const card = $('card'), answer = card.querySelector<HTMLElement>('.fcans');
  if (!answer) return;
  state.flipped = !state.flipped;
  answer.hidden = !state.flipped;
  $('grade').hidden = !state.flipped;
  drawUndo();
  page.onFlip(state.flipped);
  (card.querySelector('.fchint') as HTMLElement).textContent = state.sense && state.flipped ? SENSE_HINT[hasKeys() ? 'keys' : 'touch'] : '';
}

/** 答えの1つの欄（見出し lab と中身の HTML） */
export const row = (lab: string, html: string, cls = ''): string => '<div><p class="fclab">' + esc(lab) + '</p><p class="fctx' + (cls && ' ' + cls) + '">' + html + '</p></div>';
/** 答えの欄：意味が2つ以上なら1つずつ○×をつける行、1つなら見出し lab の欄 */
export const answer = (sense: SenseCard | null, lab: string, html: string, cls = ''): string => (sense ? senseHTML(sense) : row(lab, html, cls));

/* ---------- 一覧 ---------- */

/** 検索の文字に合うカード（絞り込みの中）。text は、カードの中の探す相手の文字 */
export function findCards(text: (c: Card) => string): Card[] {
  const q = searchText();
  return curCards().filter((c) => !q || text(c).toLowerCase().includes(q));
}
export const searchText = (): string => state.listQ.trim().toLowerCase();

/** 一覧の1枚：左に問題 q と、その下に小さく meta（記録のようすなど）、右に答え ans。どれも HTML。cls は問題の見た目 */
export const listRow = (q: string, meta: string, ans: string, cls = ''): string =>
  '<div class="lrow"><div><p class="lq' + (cls && ' ' + cls) + '">' + q + '</p><p class="lmeta">' + meta + '</p></div><div class="la">' + ans + '</div></div>';

/** cs を by の値ごとに分ける（出てくる順） */
export function groupBy<T>(cs: readonly T[], by: (c: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const c of cs) {
    const k = by(c), g = m.get(k);
    if (g) g.push(c);
    else m.set(k, [c]);
  }
  return [...m];
}
/** 区分ごとに見出しと枚数を付けて行を並べる。sub を渡すと、その値の変わるところに小見出し（枚数つき）を入れる */
export function listBySec(cs: readonly Card[], line: (c: Card) => string, sub?: (c: Card) => string): string {
  return groupBy(cs, (c) => c.sec ?? '').map(([sec, inSec]) => {
    let last = '';
    const lines = inSec.map((c) => {
      const name = sub?.(c) ?? '', head = name !== last ? '<h3>' + esc(name) + '（' + inSec.filter((x) => sub?.(x) === name).length + '）</h3>' : '';
      last = name;
      return head + line(c);
    });
    return '<section class="ltier">' + (sec && '<h2>' + esc(sec) + ' <small>' + inSec.length + '枚</small></h2>') + lines.join('') + '</section>';
  }).join('');
}

export function drawList(): void {
  const box = $('list'), hide = state.listHide, v = page.list();
  box.innerHTML = '<div class="lhead"><p class="lhow">' + esc(v.how ?? '') + (hide ? '行を押すとその行だけ出ます。' : '') + '</p>' +
    '<button class="btn small" id="lhide" aria-pressed="' + hide + '">答えを隠す</button></div>' + (v.cards.length ? '' : '<p class="lnone">見つかりませんでした。</p>') + v.html;
  $('count').textContent = v.cards.length + '枚';
  box.classList.toggle('hideans', hide);
  $('lhide').onclick = () => {
    state.listHide = !hide;
    drawList();
  };
  if (hide) box.querySelectorAll<HTMLElement>('.ltier .lrow').forEach((r) => (r.onclick = () => r.classList.toggle('open')));
}

/* ---------- 出し方・日が変わったとき ---------- */

/** 今日の復習・全カード・一覧を切りかえる */
export function setMode(mode: Mode): void {
  state.mode = mode;
  if (mode === 'due') buildQueue();
  render();
}

/** 開いたまま朝4時をまたいだら、今日の分を作り直す（前の日の分には戻れない）。作り直したら true */
function newDay(): boolean {
  if (!dayChanged()) return false;
  clearUndo();
  buildQueue();
  return true;
}
/** 画面を触らなくても、日が変わったら作り直す。答えを出しているときは、評価したあとの render で */
export function checkDay(): void {
  if (state.flipped || !newDay()) return;
  if (state.mode === 'list') drawDecks();
  else render();
  reportSoon();
}
