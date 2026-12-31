import { esc } from '../lib/cardCore';
import { page } from './state';
import type { Card, Face, SenseCard } from './types';

/**
 * カードの表（本人の希望・2026-12-31「カードの表に何を表示するかも統一したい」）。どのページのどのカードも、表はここで同じ形に組む。
 *   1. 上の行：出どころ（区分・番号など。デッキの名前は上のボタンにあるので書かない）→ 重要度（あれば）→ 記録のようす（右）
 *   2. 問題（ページごと。教材で形が違う）
 *   3. 問いの1行。答えが2つ以上のカードは、最後に「（Nつ）」を付ける。N は答えの面で ✓×△ をつける数で、ここで数える
 *      （データや問いの文に数を書かない。前はページごとに書いていて、書き忘れたデッキがあった）
 * 答えの面（ふせておく欄）はページの Face.ans のまま。
 */

/** 表で答えを求める数（2つ以上のときだけ数を出す）。ページが Face.n を書けばその数（英熟語は表に出した例文の数）、書かなければ意味の数 */
export const askCount = (f: Face, sense: SenseCard | null): number => (sense ? (f.n ?? sense.ss.length) : 0);

/**
 * 問いの1行。n が2以上なら、文の中の数（前の書き方の「（2つ）」「3つの〜」）を外して、最後に「（n つ）」を付ける。
 * 問いの文がないカードでも、答えが2つ以上なら「答えは？（n つ）」を出す
 */
export function askLine(ask: string | undefined, n: number): string {
  if (n < 2) return ask ? '<p class="fcask">' + ask + '</p>' : '';
  const text = (ask || '答えは？').replace(/（\d+つ）$/, '').replace(/^\d+つの/, '');
  return '<p class="fcask">' + text + '（' + n + 'つ）</p>';
}

/** 重要度の札（どのページも同じ。「重要度A」。A は青） */
export const impTag = (imp: string): string => (imp ? '<span class="fcimp' + (imp === 'A' ? ' a' : '') + '">重要度' + esc(imp) + '</span>' : '');

/** カードの面（表と、ふせた答え）。status は上の行の右（記録のようす） */
export function faceHTML(c: Card, f: Face, sense: SenseCard | null, status: string): string {
  const where = f.where.filter(Boolean).map(esc).join('　');
  return '<p class="fcid">' + (where && '<span>' + where + '</span>') + impTag(page.impOf(c)) + '<span class="st">' + status + '</span></p>' +
    f.front + askLine(f.ask, askCount(f, sense)) +
    '<div class="fcans" hidden>' + f.ans.join('') + '</div><p class="fchint"></p>';
}
