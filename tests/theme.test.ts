import { describe, expect, it } from 'vitest';
import { parseTheme, resolveTheme } from '../src/lib/theme';

describe('表示の明るさ（kk:theme）', () => {
  it('置き場の値を読む（はじめ・知らない値はライト）', () => {
    expect(parseTheme(null)).toBe('light');
    expect(parseTheme('xyz')).toBe('light');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('auto')).toBe('auto');
  });
  it('端末に合わせるときだけ端末の設定を見る', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
  });
});
