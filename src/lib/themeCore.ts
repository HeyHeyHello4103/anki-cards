/*
 * 表示の明るさ：light（はじめ）・dark・auto（端末の設定に合わせる）。この端末に覚えておく。
 * 勉強ホームと共通テスト過去問演習で同じファイル（一字一句同じ。2026-12-29 コードの共通化）。
 *   勉強ホーム（anki-cards）       … src/lib/themeCore.ts（src/lib/theme.ts から。React の useTheme はそちら）
 *   共通テスト過去問演習（kyotsu-kakomon） … src/theme-core.ts（src/theme.js から）
 * 片方を変えたら、もう片方にもそのまま写し、両方の tests/shared-copies の themeCoreSha256 を直す。
 *
 * 置き場は localStorage の kk:theme（同じサイトの中なので、どちらで選んでも両方に効く）。暗記カード・受験の羅針盤のページ（wabun/ など）も、
 * ページの先頭の小さなスクリプトで同じ置き場を読む。ページを開いた直後の切り替えは各 index.html の先頭で同じことをしている（白黒がちらつかないように）。
 * 「端末に合わせる」も light か dark に決めて data-theme に書く（暗い色は CSS の1か所）。
 */

export type Theme = 'light' | 'dark' | 'auto';
export const THEME_KEY = 'kk:theme';
/** ブラウザの上の帯の色（meta theme-color） */
const COLORS = { light: '#f6f5f2', dark: '#121211' };
/** 選び直したとき（このタブでも、ほかのタブでも）に window に出す知らせ */
export const THEME_CHANGED = 'study-theme-changed';

/** 置き場の値を読む（はじめ・知らない値はライト） */
export function parseTheme(v: unknown): Theme {
  return v === 'dark' || v === 'auto' ? v : 'light';
}

/** 実際に使う明るさ（auto は端末の設定で決める） */
export function resolveTheme(t: Theme, deviceDark: boolean): 'light' | 'dark' {
  return t === 'auto' ? (deviceDark ? 'dark' : 'light') : t === 'dark' ? 'dark' : 'light';
}

export function getTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return 'light';
  }
}

const darkQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function applyTheme(t: Theme = getTheme()): void {
  const mode = resolveTheme(t, !!darkQuery()?.matches);
  document.documentElement.setAttribute('data-theme', mode);
  // ブラウザの上の帯の色
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    m.content = COLORS[mode];
  });
}

export function setTheme(t: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* 保存できなくても、いま開いている間は切り替える */
  }
  applyTheme(t);
  window.dispatchEvent(new Event(THEME_CHANGED));
}

/** 端末の設定が変わったとき（auto のとき）と、ほかのタブで選び直したときに付いていく。やめるときは戻り値を呼ぶ */
export function watchTheme(): () => void {
  const q = darkQuery();
  const onDevice = () => applyTheme();
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_KEY && e.key !== null) return;
    applyTheme();
    window.dispatchEvent(new Event(THEME_CHANGED));
  };
  q?.addEventListener?.('change', onDevice);
  window.addEventListener('storage', onStorage);
  return () => {
    q?.removeEventListener?.('change', onDevice);
    window.removeEventListener('storage', onStorage);
  };
}
