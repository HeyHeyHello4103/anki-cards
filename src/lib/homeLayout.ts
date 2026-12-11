import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

/**
 * 勉強ホームの入口の並びと名前（本人の希望・2026-12-06）。
 *
 * - 自分の画面だけに効く（ほかの利用者のホームは変わらない）。入口を長押しして並べ替え・名前の変更をする（src/pages/Portal.tsx）。
 * - アカウントに保存する：Firestore の users/{uid}/home/layout（本人が読み書き、管理者は読むだけ。firestore.rules の users/{uid}/** のまま）。
 *   この端末にも写しを置き（localStorage の anki-home-layout:{uid}）、ホームはそれですぐ出す。アカウントのほうが新しければ出し直す。
 * - 入口は href で見分ける。並びは入口の href の並び（見出しをまたいだ1列。見出しの中ではこの順に並べる）。
 *   あとから足した入口（並びにない href）は、もとの並びのまま後ろに付く。もうない href は無視する。
 * - 名前は表示だけを変える（リンク先・記録は変わらない）。空にすると元の名前に戻る。
 * - 使わない入口は隠せる（本人の希望・2026-12-11「日本史選択者だったら地理カードいらない」）。hidden は隠した入口の href。
 *   隠しても並びの中の位置は残すので、戻すと元の場所に出る。記録は消さない。hidden がない古い保存は「何も隠していない」として読む。
 * キーの名前と形（order・names・hidden・at）を変えると、保存した並び・名前・隠した入口が読めなくなるので変えない。
 */

export type HomeLayout = { order: string[]; names: Record<string, string>; hidden: string[]; at: number };

export const EMPTY_LAYOUT: HomeLayout = { order: [], names: {}, hidden: [], at: 0 };
/** 名前の長さの上限 */
export const NAME_MAX = 30;

const lsKey = (uid: string) => 'anki-home-layout:' + uid;
const ref = (uid: string) => doc(db, 'users', uid, 'home', 'layout');

/** 保存した形を読む（形が違うところは捨てる） */
export function parseLayout(raw: unknown): HomeLayout {
  if (!raw || typeof raw !== 'object') return EMPTY_LAYOUT;
  const r = raw as Partial<Record<keyof HomeLayout, unknown>>;
  const hrefs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((h): h is string => typeof h === 'string' && h !== ''))] : []);
  const order = hrefs(r.order);
  const hidden = hrefs(r.hidden);
  const names: Record<string, string> = {};
  if (r.names && typeof r.names === 'object') {
    for (const [h, n] of Object.entries(r.names as Record<string, unknown>)) {
      const t = typeof n === 'string' ? n.trim().slice(0, NAME_MAX) : '';
      if (h && t) names[h] = t;
    }
  }
  return { order, names, hidden, at: typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : 0 };
}

/** 入口を保存した並びに並べかえる。並びにない入口は、もとの並びのまま後ろに付ける */
export function sortPages<T extends { href: string }>(pages: T[], order: string[]): T[] {
  const pos = new Map(order.map((h, i) => [h, i]));
  return pages
    .map((p, i) => ({ p, k: pos.has(p.href) ? (pos.get(p.href) as number) : order.length + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.p);
}

/** 表示する名前（変えていなければ元の名前） */
export function nameOf(layout: HomeLayout, page: { href: string; title: string }): string {
  return layout.names[page.href] || page.title;
}

/**
 * 見出し1つの中の並びを newGroup（その見出しの入口の href を新しい順に並べたもの）にした、全体の並びを返す。
 * all は今の表示の並び（見出しをまたいだ全部の入口の href）。ほかの見出しの入口の位置は変えない。
 */
export function reorderGroup(all: string[], newGroup: string[]): string[] {
  const inGroup = new Set(newGroup);
  let i = 0;
  return all.map((h) => (inGroup.has(h) ? newGroup[i++] : h));
}

/** 並びの中で from 番目を to 番目へ動かす */
export function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = list.slice();
  const [x] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, x);
  return next;
}

/** 名前を変える（空・元の名前と同じなら、変えた名前を消して元に戻す） */
export function rename(layout: HomeLayout, href: string, name: string, original: string): HomeLayout {
  const t = name.trim().slice(0, NAME_MAX);
  const names = { ...layout.names };
  if (!t || t === original) delete names[href];
  else names[href] = t;
  return { ...layout, names };
}

/** 入口を隠す・戻す（hidden を変えるだけ。並びの中の位置はそのまま） */
export function setHidden(layout: HomeLayout, href: string, hide: boolean): HomeLayout {
  const rest = layout.hidden.filter((h) => h !== href);
  return { ...layout, hidden: hide ? [...rest, href] : rest };
}

/** 隠していない入口だけにする */
export function shownPages<T extends { href: string }>(pages: T[], hidden: string[]): T[] {
  const set = new Set(hidden);
  return pages.filter((p) => !set.has(p.href));
}

/** この端末に置いた写し */
export function readLocalLayout(uid: string): HomeLayout {
  try {
    return parseLayout(JSON.parse(localStorage.getItem(lsKey(uid)) || 'null'));
  } catch {
    return EMPTY_LAYOUT;
  }
}

function writeLocal(uid: string, layout: HomeLayout) {
  try {
    localStorage.setItem(lsKey(uid), JSON.stringify(layout));
  } catch {
    // 端末に置けなくても、アカウントには保存する
  }
}

/** 新しいほうを決める：アカウントのほうが新しければ 'remote'、この端末のほうが新しければ 'local'、同じなら null */
export function newer(local: HomeLayout, remote: HomeLayout): 'local' | 'remote' | null {
  if (remote.at > local.at) return 'remote';
  if (local.at > remote.at) return 'local';
  return null;
}

/**
 * アカウントと合わせる。アカウントのほうが新しければこの端末の写しを書き換えて返す。
 * この端末のほうが新しければ（電波がない・ログインの確認前に変えた分）アカウントに送り、null を返す
 */
export async function syncLayout(uid: string, local: HomeLayout): Promise<HomeLayout | null> {
  const s = await getDoc(ref(uid));
  const remote = s.exists() ? parseLayout(s.data()) : EMPTY_LAYOUT;
  const w = newer(local, remote);
  if (w === 'remote') {
    writeLocal(uid, remote);
    return remote;
  }
  if (w === 'local') await setDoc(ref(uid), local);
  return null;
}

/** 並び・名前・隠した入口を保存する（この端末とアカウント。電波がなければ、つながったときに送られる） */
export async function saveLayout(uid: string, layout: HomeLayout): Promise<HomeLayout> {
  const v: HomeLayout = { order: layout.order, names: layout.names, hidden: layout.hidden, at: Date.now() };
  writeLocal(uid, v);
  await setDoc(ref(uid), v);
  return v;
}
