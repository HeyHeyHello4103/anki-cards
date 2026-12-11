/**
 * 勉強ホームの入口の並びと名前のうち、この端末の写し（localStorage）だけを読む部分（src/lib/homeLayout.ts）。
 * 和文英訳・地理・古文単語330・東大リスニングなどのページ（src/lib/pageNameApply.ts）からも読むので、Firebase を読み込まない。
 * ここで Firebase（src/lib/firebase.ts）を読み込むと、各ページの bridge.ts の Firestore の準備と重なってエラーになり、
 * 「読み込んでいます…」から進まなくなる（2026-12-11 に起きた。tests/page-name.test.ts で確かめる）。
 */

export type HomeLayout = { order: string[]; names: Record<string, string>; hidden: string[]; at: number };

export const EMPTY_LAYOUT: HomeLayout = { order: [], names: {}, hidden: [], at: 0 };
/** 名前の長さの上限 */
export const NAME_MAX = 30;

export const lsKey = (uid: string) => 'anki-home-layout:' + uid;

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

/** 表示する名前（変えていなければ元の名前） */
export function nameOf(layout: HomeLayout, page: { href: string; title: string }): string {
  return layout.names[page.href] || page.title;
}

/** この端末に置いた写し */
export function readLocalLayout(uid: string): HomeLayout {
  try {
    return parseLayout(JSON.parse(localStorage.getItem(lsKey(uid)) || 'null'));
  } catch {
    return EMPTY_LAYOUT;
  }
}

export function writeLocal(uid: string, layout: HomeLayout) {
  try {
    localStorage.setItem(lsKey(uid), JSON.stringify(layout));
  } catch {
    // 端末に置けなくても、アカウントには保存する
  }
}
