import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// テストは日本時間で動かす（サイトの日付と「今日」の区切りは、端末の時間帯にかかわらず日本時間。src/lib/dates.ts）。
// テストの中の new Date(年, 月, 日, 時) は日本時間の時刻として書いている。ほかの時間帯でも同じ結果になることは
// tests/jst-day.test.ts が時間帯を切りかえて確かめる。testTimeout は、混んでいる機械で時間切れになって公開が止まらないように長くしてある
export default mergeConfig(viteConfig, defineConfig({ test: { env: { TZ: 'Asia/Tokyo' }, testTimeout: 30_000 } }));
