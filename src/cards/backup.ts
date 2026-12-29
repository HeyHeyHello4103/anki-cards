import { fixRecs, hasAccount, keepLocal, sendAll } from './records';
import { reportSoon } from './report';
import { refresh } from './screen';
import { SRS, page } from './state';
import type { AccountDoc, Rec, Srs } from './types';

/** 記録の書き出し・取り込み（docs/DESIGN.md）。「記録を書き出す」で出た文字か保存したファイルを、「記録を取り込む」で戻す */

/** 記録のファイルの app → ページの名前 */
const PAGES = new Map([
  ['wabun-cards', '和文英訳・英熟語・英単語'],
  ['kobun330-cards', '古文・漢文'],
  ['chiri-cards', '地理'],
  ['ichimon-cards', '一問一答'],
]);

/* ---------- 書き出し ---------- */

/** 今の記録の控え（{app, v, exported, cards}）。学習の進み具合を Claude に分析してもらうときにも、これを渡す */
export const exportText = (): string => JSON.stringify({ app: page.app, v: 1, exported: Date.now(), cards: SRS });

/** wabun-records-20261229.json など */
function fileName(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return page.app.replace(/-cards$/, '') + '-records-' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '.json';
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function wireExport(): void {
  const box = $('expBox'), text = $<HTMLTextAreaElement>('expTx'), msg = $('expMsg');
  const select = () => {
    text.focus();
    text.select();
  };
  $('exp').onclick = () => {
    box.hidden = !box.hidden;
    if (box.hidden) return;
    text.value = exportText();
    select();
  };
  $('expCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      msg.textContent = 'コピーしました';
    } catch {
      select();
      msg.textContent = 'コピーできなかったので、文字を選んだ状態にしました。長押しかCtrl+Cでコピーしてください';
    }
  };
  $('expSave').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text.value || exportText()], { type: 'application/json' }));
    a.download = fileName(new Date());
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
}

/* ---------- 取り込み ---------- */

const isObj = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
const isTime = (n: unknown): boolean => Number.isFinite(n);

/** 書き出した文字を JSON として読む。読めなければ null */
export function parseBackup(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '').trim());
  } catch {
    return null;
  }
}

/** 控え o の記録を取り出す（形の違う記録は除く）。このページの控えでなければ、画面に出す文を err に入れる */
export function readBackup(o: unknown): { cards: Srs; total: number } | { err: string } {
  const notBackup = { err: '書き出した記録ではありません。「記録を書き出す」で出た文字を、最初から最後まですべてコピーできているか確かめてください' };
  if (!isObj(o)) return notBackup;
  if (o.app !== page.app) {
    const other = PAGES.get(String(o.app));
    return other ? { err: 'これは' + other + 'の記録です。' + other + 'のページで取り込んでください' } : notBackup;
  }
  if (!isObj(o.cards)) return notBackup;
  const good = Object.entries(o.cards).filter(([k, r]) => k !== '__proto__' && isObj(r) && isTime(r.due) && (r.last === undefined || typeof r.last === 'number'));
  return { cards: Object.fromEntries(good) as Srs, total: good.length };
}

/** 控えの記録を足す。カードごとに last が新しいほうを残すので、何度取り込んでも今の記録は消えない。取り込んだ数を返す */
export function addBackup(cards: Srs): number {
  const last = (r: Rec) => r.last || 0;
  const newer = Object.keys(cards).filter((k) => !SRS[k] || last(cards[k]) > last(SRS[k]));
  for (const k of newer) SRS[k] = cards[k];
  return newer.length;
}

/** 控えの記録を取り込んで、保存する。text は画面に出す文、sent はアカウントに保存できたか */
async function restore({ cards, total }: { cards: Srs; total: number }): Promise<{ text: string; sent: boolean }> {
  const n = addBackup(cards), read = total + '件の記録を読み、', send = async () => hasAccount() && (await sendAll());
  if (!n) return { text: read + '今の記録のほうが新しいので、変えたところはありません', sent: await send() };
  fixRecs();
  const kept = keepLocal();
  reportSoon();
  const sent = await send();
  refresh();
  const wait = hasAccount() ? 'アカウントにはまだ保存できていません。つながったら自動で送ります'
    : kept ? 'アカウントには、つながったときに保存します'
    : 'この端末の保存がいっぱいで、まだ保存できていません。ページを閉じずに、電波のよい所でお待ちください';
  return { text: read + n + '件を取り込みました' + (sent ? '' : '。' + wait), sent };
}
const FAILED = '取り込めませんでした。ページを開き直して、もう一度取り込んでください';
const UNREAD = 'ファイルを読めませんでした。もう一度選んでください';

/** 選んだファイルの文字。選んでいなければ undefined、読めなければ null。同じファイルをもう一度選べるように、欄は空に戻す */
async function pickedText(file: HTMLInputElement): Promise<string | null | undefined> {
  const text = await file.files?.[0]?.text().catch(() => null);
  file.value = '';
  return text;
}

function wireImport(): void {
  const box = $('recInBox'), text = $<HTMLTextAreaElement>('recInTx'), file = $<HTMLInputElement>('recInFile'), msg = $('recInMsg');
  let busy = false;
  const run = async (from: string) => {
    if (busy) return;
    if (!from.trim()) {
      msg.textContent = '書き出した記録の文字を貼り付けるか、「ファイルを選ぶ」で保存したファイルを選んでください';
      return;
    }
    const got = readBackup(parseBackup(from));
    if ('err' in got || !got.total) {
      msg.textContent = 'err' in got ? got.err : 'この控えには、まだ記録が1件も入っていません';
      return;
    }
    busy = true;
    msg.textContent = '取り込んでいます…';
    try {
      msg.textContent = (await restore(got)).text;
      text.value = '';
    } catch {
      msg.textContent = FAILED;
    } finally {
      busy = false;
    }
  };
  $('recIn').onclick = () => {
    box.hidden = !box.hidden;
    if (box.hidden) return;
    msg.textContent = '';
    box.scrollIntoView({ block: 'nearest' });
  };
  $('recInGo').onclick = () => void run(text.value);
  $('recInPick').onclick = () => file.click();
  file.onchange = async () => {
    const from = await pickedText(file);
    if (from === null) msg.textContent = UNREAD;
    else if (from !== undefined) await run(from);
  };
}

export function wireBackup(): void {
  wireExport();
  wireImport();
}

/* ---------- 前のアーティファクト版の記録（英語・地理の #mig の欄） ---------- */

/**
 * アーティファクト版で書き出した記録を、アカウントに取り込む欄。取り込んだら mark（アカウントの imported）に印を付ける。
 * pending は、はじめて開いたときに bridge.ts が預かった記録。もう一度出すときは、URL の最後に #import を付けて開く
 */
export function openMigration(mark: AccountDoc, pending: unknown): void {
  const box = $('mig'), msg = $('migMsg');
  const run = async (o: unknown) => {
    const got = readBackup(o);
    if ('err' in got) {
      msg.textContent = got.err;
      return;
    }
    msg.textContent = '取り込んでいます…';
    try {
      const { text, sent } = got.total ? await restore(got) : { text: 'カードを読み込みました', sent: true };
      if (sent) await mark.set({ at: Date.now(), n: got.total });
      msg.textContent = text;
      if (sent) setTimeout(() => (box.hidden = true), 6_000);
    } catch {
      msg.textContent = FAILED;
    }
  };
  const file = document.getElementById('migFile') as HTMLInputElement | null;
  const text = document.getElementById('migTx') as HTMLTextAreaElement | null;
  if (file) {
    file.onchange = async () => {
      const from = await pickedText(file);
      if (from === null) msg.textContent = UNREAD;
      else if (from !== undefined) await run(parseBackup(from));
    };
  }
  if (text) {
    $('migGo').onclick = async () => {
      const from = text.value;
      text.value = '';
      await run(parseBackup(from));
    };
  }
  if (pending || location.hash === '#import') box.hidden = false;
  if (pending) void run(pending);
}
