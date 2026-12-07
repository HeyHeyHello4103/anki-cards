// 表示の明るさ：light（はじめ）・dark・auto（端末の設定に合わせる）。この端末に覚えておく。
// 置き場は共通テスト過去問演習と同じ localStorage の kk:theme（同じサイトの中なので、どちらで選んでも両方に効く）。
// 暗記カード・受験の羅針盤のページ（wabun/ など）も、ページの先頭の小さなスクリプトで同じ置き場を読む。
// ページを開いた直後の切り替えは index.html の先頭で同じことをしている（白黒がちらつかないように）。
import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'auto';
export const THEME_KEY = 'kk:theme';
const COLORS = { light: '#f6f5f2', dark: '#121211' };
const CHANGED = 'study-theme-changed';

export function parseTheme(v: string | null | undefined): Theme {
  return v === 'dark' || v === 'auto' ? v : 'light';
}

/** 実際に使う明るさ（auto は端末の設定で決める） */
export function resolveTheme(t: Theme, deviceDark: boolean): 'light' | 'dark' {
  return t === 'auto' ? (deviceDark ? 'dark' : 'light') : t;
}

export function getTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return 'light';
  }
}

const darkQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function applyTheme(t: Theme = getTheme()) {
  const mode = resolveTheme(t, !!darkQuery()?.matches);
  document.documentElement.setAttribute('data-theme', mode);
  // ブラウザの上の帯の色
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    m.content = COLORS[mode];
  });
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* 保存できなくても、いま開いている間は切り替える */
  }
  applyTheme(t);
  window.dispatchEvent(new Event(CHANGED));
}

/** 端末の設定が変わったとき（auto のとき）と、ほかのタブで選び直したときに付いていく */
export function watchTheme() {
  const q = darkQuery();
  const onDevice = () => applyTheme();
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_KEY && e.key !== null) return;
    applyTheme();
    window.dispatchEvent(new Event(CHANGED));
  };
  q?.addEventListener?.('change', onDevice);
  window.addEventListener('storage', onStorage);
  return () => {
    q?.removeEventListener?.('change', onDevice);
    window.removeEventListener('storage', onStorage);
  };
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setState] = useState<Theme>(getTheme);
  useEffect(() => {
    const on = () => setState(getTheme());
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);
  return [theme, setTheme];
}
