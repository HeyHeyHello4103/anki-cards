// 表示の明るさ。しくみ（置き場 kk:theme・読み方・data-theme への書き方・ほかのタブへの付いていき方）は、
// 共通テスト過去問演習と同じファイル src/lib/themeCore.ts（2026-12-29 コードの共通化）。ここは React で使う useTheme と、同じ名前で出し直すだけ。
import { useEffect, useState } from 'react';
import { getTheme, setTheme, THEME_CHANGED, type Theme } from './themeCore';

export { applyTheme, getTheme, parseTheme, resolveTheme, setTheme, THEME_CHANGED, THEME_KEY, watchTheme } from './themeCore';
export type { Theme } from './themeCore';

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setState] = useState<Theme>(getTheme);
  useEffect(() => {
    const on = () => setState(getTheme());
    window.addEventListener(THEME_CHANGED, on);
    return () => window.removeEventListener(THEME_CHANGED, on);
  }, []);
  return [theme, setTheme];
}
