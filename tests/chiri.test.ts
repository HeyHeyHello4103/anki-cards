import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { check } from '../tools/chiri-data.mjs';

// 地理 一問一答カード（chiri/。docs/CHIRI.md）
const page = fs.readFileSync(new URL('../chiri/index.html', import.meta.url), 'utf8');

describe('地理 一問一答カード：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-chiri"）', () => {
    expect(page).toContain('<script type="text/x-chiri" id="app">');
    expect(page).toContain('src="/src/chiri/bridge.ts"');
  });
  it('カードの中身は平文のファイルから読まない（data.bin を bridge.ts が開く）', () => {
    expect(page).not.toMatch(/getJSON\("chiri-data\.json"\)|fetch\("maps\.json"\)/);
    expect(page).toContain('window.CHIRI.data');
  });
  it('アーティファクト版の記録は取り込まない（サイトでは最初から始める）', () => {
    expect(page).not.toContain('__chiriPending');
    expect(page).not.toContain('setupImport');
  });
  it('鍵を入れる欄と、勉強ホームへ戻るリンクがある', () => {
    for (const id of ['mig', 'migLead', 'migTx', 'migGo', 'migMsg', 'sync']) expect(page).toContain(`id="${id}"`);
    expect(page).toContain('<a class="home" href="../">');
  });
});

describe('地理 一問一答カード：データの確かめ', () => {
  const card = (id: string, extra = {}) => ({ id, q: '問', a: '答', ...extra });
  const maps = { regions: {}, items: { m1: {} } };
  it('正しい形なら枚数を返す', () => {
    expect(check({ decks: [{ key: 'a', name: 'A', cards: [card('x'), card('y', { map: 'm1', ss: ['1', '2'] })] }] }, maps)).toBe(2);
  });
  it('カードIDの重なり・ない地図・項目が1つの ss は止める', () => {
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x'), card('x')] }] }, maps)).toThrow();
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { map: 'nai' })] }] }, maps)).toThrow();
    expect(() => check({ decks: [{ key: 'a', name: 'A', cards: [card('x', { ss: ['1'] })] }] }, maps)).toThrow();
  });
});
