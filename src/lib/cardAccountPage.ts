import { COPY, copyOnce, deviceStore, offline, retry, waitOf, type DeviceStore } from './cardAccount';
import { readHomeLogin } from './homeLogin';
import { spectating } from './spectate';

/**
 * 暗記カードのページの index.html から、bridge.ts より前に読む。
 * ページの本体（<script id="app">）が、端末の控え・アカウントとのつなぎ方（src/lib/cardAccount.ts）を window.CardAccount から使えるようにする。
 */
const ls = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const api = {
  /** ページの端末の控え。だれの分かは、勉強ホームで確かめたログイン（src/lib/homeLogin.ts）で決める。違っていたら、アカウントを読んだあとに直す（settle） */
  store: (app: string): DeviceStore => deviceStore(app, spectating() ? '' : (readHomeLogin()?.uid ?? ''), ls(), Date.now()),
  retry,
  waitOf,
  offline,
  copyOnce: (of: Parameters<typeof copyOnce>[0], snaps: Parameters<typeof copyOnce>[1], app: string, uid: string) => copyOnce(of, snaps, `${app}-${COPY}:${uid}`, ls()),
};

declare global {
  interface Window {
    CardAccount?: typeof api;
  }
}

window.CardAccount = api;
