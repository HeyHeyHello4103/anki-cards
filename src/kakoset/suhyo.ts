/**
 * 数表（三角比の表・常用対数表・正規分布表・平方根の表）。過去問セットの数学の問題で「数表」ボタンから、タイマーの帯の下に出す。
 * 値は共通テスト過去問演習と一字一句同じファイル src/lib/suhyoCore.ts（mpmath で50桁まで計算し、小数第5位を四捨五入。
 * 共通テストの問題冊子の表と照合済み）。東大などの二次試験の冊子には数表はついていないが、本人の希望（2026-12-08「共通テストの化学や数学で
 * 表を見やすくする機能を、東大二次の過去問演習にも」）で、共通テストのときと同じく数学の問題にはいつも4つとも出す。
 * 正規分布表は共通テスト 2025年度からの形（z₀、0.0〜3.5 の行）。
 */
import { LOG, NORM, SQRT, TRIG, type SuhyoKey } from '../lib/suhyoCore';

// 表の値と名前は、共通テスト過去問演習と同じファイル src/lib/suhyoCore.ts（2026-12-29 コードの共通化）。ここからも同じ名前で使える
export { LOG, NORM, SQRT, SUHYO_KEYS, SUHYO_NAME, SUHYO_SHORT, TRIG } from '../lib/suhyoCore';
export type { SuhyoKey } from '../lib/suhyoCore';

/** 表の形：見出しの行と、行ごとの [行の見出し, 値…]。長い表は2つに分けて横に並べる（冊子と同じ） */
export type SuhyoTable = { head: string[]; rows: string[][] };

export function suhyoTables(k: SuhyoKey): SuhyoTable[] {
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  if (k === 'norm') {
    const cols = ['0.00', '0.01', '0.02', '0.03', '0.04', '0.05', '0.06', '0.07', '0.08', '0.09'];
    return [{ head: ['z₀', ...cols], rows: range(0, 35).map((i) => [(i / 10).toFixed(1), ...NORM.slice(i * 10, i * 10 + 10)]) }];
  }
  if (k === 'sankaku')
    return [
      [0, 44],
      [45, 90],
    ].map(([a, b]) => ({ head: ['角', '正弦（sin）', '余弦（cos）', '正接（tan）'], rows: range(a, b).map((i) => [i + '°', ...TRIG.slice(i * 3, i * 3 + 3)]) }));
  if (k === 'log')
    return [
      [10, 54],
      [55, 99],
    ].map(([a, b]) => ({
      head: ['数', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
      rows: range(a, b).map((r) => [(r / 10).toFixed(1), ...LOG.slice((r - 10) * 10, (r - 10) * 10 + 10)]),
    }));
  return [
    [1, 25],
    [26, 50],
  ].map(([a, b]) => ({ head: ['n', '√n'], rows: range(a, b).map((i) => [String(i), SQRT[i - 1]]) }));
}
