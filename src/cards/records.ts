import { alignDues, canon, pickRec, pruneUndone, shardOf, takeRemote } from '../lib/cardCore';
import { deviceStore, localStore, offline, waitOf, type DeviceStore } from '../lib/cardAccount';
import { readHomeLogin } from '../lib/homeLogin';
import { spectating } from '../lib/spectate';
import { levelDues } from './intervals';
import { reportSoon } from './report';
import { refresh } from './screen';
import { SRS, UNDONE, decks, page, state } from './state';
import type { AccountDoc, AccountSnap, Rec, Srs } from './types';

/**
 * 学習の記録の保存。この端末の控え（src/lib/cardAccount.ts）とアカウントの両方に置く（docs/DESIGN.md「記録の保存」）。
 * どちらも、カードごとに last（最後に評価した時刻）が新しいほうを残す。書く前に必ず相手の分を取り込むので、別のタブ・別の端末で進めた分は消えない。
 * アカウントは page.shards 個の文書に分ける（1つの文書に入る量に上限があるため）。
 */

/* ---------- この端末の控え ---------- */

let store: DeviceStore;
/** アカウントにつながらない・この端末に書けない */
let syncBad = false, localBad = false;

/** この端末の控えを開いて、記録を SRS・UNDONE に入れる。だれの控えかは、勉強ホームで確かめたログインで決める（違っていたら、アカウントを読んだあとに settle で直す） */
export function loadRecords(): void {
  store = deviceStore(page.app, spectating() ? '' : (readHomeLogin()?.uid ?? ''), localStore(), Date.now());
  const { srs, undone } = store.load();
  Object.assign(SRS, srs);
  Object.assign(UNDONE, undone);
  alignDues(SRS);   // 前の版（夜0時区切り）が付けた復習日を、同じ日の朝4時に置き直す（日付は変わらない）
  if (pruneUndone(UNDONE, SRS, Date.now())) saveUndone();
  state.ready = Object.keys(SRS).length > 0;   // 記録のない端末では、アカウントの記録が届くまでカードを出さない（account.ts）
}
/** 今の控えの持ち主の印（はじめの人は ""） */
export const recordSlot = (): string => store.slot();
/** 控えが uid の人のものでなければ、その人の控えに入れかえる（前の控えは残す）。入れかえたら true */
export const settleRecords = (uid: string, account: Srs): boolean => store.settle(uid, account, SRS, UNDONE);

/** 1つ戻るで取り消した記録の覚えを書く（keepLocal より先に。src/lib/cardAccount.ts） */
export function saveUndone(): void {
  store.saveUndone(UNDONE);
}
/** この端末に書く（ほかのタブで解いた分を先に取り込む）。いっぱいで書けなければ知らせる。書けたら true */
export function keepLocal(): boolean {
  const ok = store.save(SRS, UNDONE);
  if (ok === localBad) {
    localBad = !ok;
    showSync();
  }
  return ok;
}
/** 同じページを開いているほかのタブで解いた分を、この画面に取り込む */
export function pullTab(): void {
  if (store.pull(SRS, UNDONE)) refresh();
}
/** ほかのタブが、この控えに書いた知らせ（storage）か */
export const isMyRecords = (key: string | null): boolean => store.isMine(key);

/** 記録を読んだ・取り込んだ・デッキを読み込んだあとにかける処理（何度かけても同じ）。復習日を朝4時に置き直すのが、いちばん先。変えたら true */
export function fixRecs(): boolean {
  return [alignDues(SRS), page.fixRecs(), levelDues()].some(Boolean);
}
/** カードを作り直して id が変わったとき、前の id（card.old）の記録を引き継ぐ（地理・一問一答の page.fixRecs）。引き継いだら true */
export function inheritOld(): boolean {
  let changed = false;
  for (const d of decks()) {
    for (const c of d.cards) {
      const old = c.old && !SRS[c.id] ? SRS[c.old] : undefined;
      if (!old) continue;
      SRS[c.id] = pickRec(old) as Rec;
      changed = true;
    }
  }
  return changed;
}

/* ---------- アカウント ---------- */

/** 記録の文書（読めるまでは null。読めるまで送らない） */
let shards: AccountDoc[] | null = null;
/** 各文書に入っていると分かっている記録（キー → 中身の文字） */
let sent: Record<string, string>[] = [];
const shardAt = (key: string): number => shardOf(key, page.shards);
const sentAt = (i: number): Record<string, string> => (sent[i] ??= {});

/** アカウントの記録を読み終えた。ここから送れる */
export function openAccount(docs: AccountDoc[]): void {
  shards = docs;
  setSyncBad(false);
}
export const hasAccount = (): boolean => !!shards;
export function setSyncBad(bad: boolean): void {
  syncBad = bad;
  showSync();
}
/** 保存がうまくいっていないときだけ知らせる（うまくいっていれば何も出さない） */
function showSync(): void {
  const el = document.getElementById('sync');
  if (!el) return;
  el.textContent = localBad
    ? shards && !syncBad
      ? 'この端末の保存がいっぱいです。記録はアカウントに保存しています'
      : 'この端末の保存がいっぱいで、記録を保存できていません。ページを閉じずに、電波のよい所でお待ちください'
    : syncBad
      ? 'アカウントに保存できていません。記録はこの端末に残っていて、つながったら自動で送ります'
      : '';
}

export const cardsIn = (snap: AccountSnap): Srs => (snap.exists && (snap.data() as { cards?: Srs } | undefined)?.cards) || {};

/** 記録 cards のうち、新しいほうを取り込む（1つ戻るで取り消した記録は取り込まない）。変わったら true */
export function mergeCards(cards: Srs): boolean {
  let changed = false;
  for (const k in cards) {
    if (!takeRemote(SRS[k], cards[k], UNDONE[k])) continue;
    SRS[k] = cards[k];
    changed = true;
  }
  if (changed) {
    fixRecs();
    keepLocal();
  }
  return changed;
}
/** アカウントの i 番目の文書を取り込む。変わったら true */
export function mergeShard(snap: AccountSnap, i: number): boolean {
  if (!snap.exists) return false;
  const cards = cardsIn(snap), known = sentAt(i);
  for (const k in cards) known[k] = canon(cards[k]);
  return mergeCards(cards);
}

/** i 番目の文書に入れる記録 */
function shardCards(i: number): Srs {
  const out: Srs = {};
  for (const k in SRS) if (shardAt(k) === i) out[k] = SRS[k];
  return out;
}
/** 送るものがある文書の番号：中身の違う記録があるか、1つ戻るで消した記録が残っている */
function dirtyShards(): number[] {
  const dirty = new Set<number>();
  for (const k in SRS) {
    const i = shardAt(k);
    if (!dirty.has(i) && sentAt(i)[k] !== canon(SRS[k])) dirty.add(i);
  }
  for (let i = 0; i < page.shards; i++) if (!dirty.has(i) && Object.keys(sentAt(i)).some((k) => !SRS[k])) dirty.add(i);
  return [...dirty];
}
/** まだアカウントに入っていない記録があるか */
export const hasUnsent = (): boolean => dirtyShards().length > 0;

/* 送るのは、20枚ごと・最初の未保存から30秒後・今日の分を終えたとき・画面を離れたときにまとめる（文書ごとに読む＋書くが1回ずつかかるため。
   無料枠は1日 読み5万・書き2万。2026-12-09 本人の了承）。この端末にはすぐ書くので、送る前に閉じても、次に開いたときに送られる */
const PUSH_EVERY = 20, PUSH_DELAY_MS = 30_000;
let timer: ReturnType<typeof setTimeout> | null = null;
/** まだ送っていない回数・続けて送れなかった回数 */
let unsent = 0, fails = 0;
let writing = false, again = false;

function pushLater(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(pushNow, ms);
}
/** 待たずに送る */
export function pushNow(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  unsent = 0;
  void pushRemote();
}
/** 送れていないもの（待っている分・送れなかった分）があれば、待たずに送る */
export function pushRest(): void {
  if (unsent || fails) pushNow();
}
/** 送れなかった分があれば、待たずに送り直す */
export function pushFailed(): void {
  if (fails) pushNow();
}
/** 評価したあとの保存。この端末に書けないときは、すぐアカウントへ送る */
export function saveAll(): void {
  reportSoon();
  if (!keepLocal() || ++unsent >= PUSH_EVERY) pushNow();
  else if (!timer) pushLater(PUSH_DELAY_MS);
}

/** 変わった文書を1つ送る。別の端末で進めた分を取り込んでから書く。読むのと書くのは1つなので、途中で電波が切れても古い中身で上書きしない（src/lib/bridgeCommon.ts の merge） */
async function pushShard(doc: AccountDoc, i: number): Promise<void> {
  let wrote: Record<string, string> = {};
  await doc.merge((snap) => {
    mergeShard(snap, i);
    const cards = shardCards(i);
    wrote = Object.fromEntries(Object.entries(cards).map(([k, r]) => [k, canon(r)]));
    return { cards, updated: Date.now() };
  });
  sent[i] = wrote;   // 1つ戻るで消した記録は、もう入っていない
}
/** 変わった文書を全部送る。送れなければ、間をあけてもう一度送る */
export async function pushRemote(): Promise<void> {
  if (!shards) return;
  if (writing) {
    again = true;
    return;
  }
  writing = true;
  let ok = true;
  for (const i of dirtyShards()) {
    try {
      await pushShard(shards[i], i);
    } catch (e) {
      ok = false;
      if (offline(e)) break;   // つながらないなら、ほかの文書もあとでまとめて送る
    }
  }
  writing = false;
  fails = ok ? 0 : fails + 1;
  setSyncBad(!ok);
  const more = again;
  again = false;
  if (!ok) pushLater(waitOf(fails));
  else if (more) void pushRemote();
  else if (!timer && hasUnsent()) pushLater(PUSH_DELAY_MS);   // 取り込んだときに直した記録（fixRecs）が残っていれば、あとで送る
}
/** 書いている途中か（途中なら、アカウントの読み直しは次の機会に） */
export const isWriting = (): boolean => writing;

/** 今すぐ全部送って、終わるまで待つ（記録の取り込みのあと）。全部送れたら true */
export async function sendAll(): Promise<boolean> {
  for (let n = 0; n < 2 && hasUnsent(); n++) {
    await pushRemote();
    while (writing) await new Promise((r) => setTimeout(r, 300));
  }
  return !hasUnsent();
}

