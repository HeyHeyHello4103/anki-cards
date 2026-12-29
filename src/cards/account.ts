import { COPY, copyOnce, localStore, retry } from '../lib/cardAccount';
import { clearUndo } from './grade';
import { limits, limitsKey } from './limits';
import { cardsIn, fixRecs, hasUnsent, isWriting, mergeCards, mergeShard, openAccount, pushRemote, setSyncBad, settleRecords } from './records';
import { openReport } from './report';
import { drawLimNow, refresh, render } from './screen';
import { decks, page, state } from './state';
import { buildQueue } from './today';
import type { AccountDoc } from './types';

/**
 * アカウントにつなぐ（ログインしていなければ、この端末だけに保存）。
 * 読めるまでは送らない。読めなければ知らせて、電波が戻ったとき・画面に戻ったとき・間をあけて、読めるまでくり返す（src/lib/cardAccount.ts の retry）。
 */

/** 記録のない端末で、アカウントの記録を待つ長さ */
const START_WAIT_MS = 10_000;

/** ページの bridge.ts が渡す窓口 */
interface Bridge {
  use: (name: 'db' | 'user') => Promise<unknown>;
}

/** カードを出しはじめる。記録のない端末（新しい端末など）では、アカウントの記録が届く前に解くと進み具合が初めからになるので、届くまで待つ */
function start(): void {
  if (state.ready) return;
  state.ready = true;
  if (!decks().length) return;   // まだカードを読み込んでいなければ、読み込んだときに出る
  buildQueue();
  render();
}

/** ログインしている人の、このページの文書を開く関数。ログインしていなければ null */
async function openDocs(): Promise<{ uid: string; at: (name: string) => AccountDoc } | null> {
  const bridge = (window as { claude?: Partial<Bridge> }).claude;
  if (!bridge?.use) return null;
  const db = (await bridge.use('db')) as { doc: (path: string) => AccountDoc } | null;
  const user = (await bridge.use('user')) as { id: () => Promise<string> } | null;
  const uid = db && user ? await user.id() : '';
  return db && uid ? { uid, at: (name) => db.doc('data/users/' + uid + '/' + name) } : null;
}

async function link(): Promise<void> {
  const account = await openDocs();
  if (!account) return;   // 案内は bridge.ts が出す
  const { uid, at } = account;
  const own = (name: string) => at(page.docs + name);
  const docs = Array.from({ length: page.shards }, (_, i) => own('srs-' + i));
  const snaps = await Promise.all(docs.map((d) => d.get()));
  const legacy = page.legacyDoc ? cardsIn(await at(page.legacyDoc).get()) : {};

  /* この端末の控えがこの人のものかを確かめてから、アカウントの記録を取り込む */
  let changed = settleRecords(uid, Object.assign({}, legacy, ...snaps.map(cardsIn)));
  if (changed) {
    limits.use(limitsKey());
    clearUndo();
    fixRecs();
  }
  if (mergeCards(legacy)) changed = true;
  snaps.forEach((s, i) => {
    if (mergeShard(s, i)) changed = true;
  });
  await limits.attach(own('limits'), () => {
    refresh();
    drawLimNow();
  });
  if (!state.ready) start();
  else if (changed) refresh();

  await copyOnce(own, snaps, page.app + '-' + COPY + ':' + uid, localStore());   // この版がはじめて書く前に、アカウントの記録の写しを1回だけ作る
  openAccount(docs);
  openReport(own('today'));
  if (hasUnsent()) void pushRemote();
  page.onAccount?.(at);

  /* 画面に戻ってきたとき、別の端末で進めた分を取り込む */
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || isWriting()) return;
    try {
      const now = await Promise.all(docs.map((d) => d.get()));
      if (now.map(mergeShard).some(Boolean)) refresh();
    } catch {
      // 読めなければ、次に戻ってきたときに
    }
  });
}

export function connect(): void {
  void retry(link, () => setSyncBad(true)).now().then(start);
  setTimeout(start, START_WAIT_MS);
}
