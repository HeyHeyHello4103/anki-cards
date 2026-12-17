import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

// 暗記カードの「新規/日」に上限なしを選べる（本人の希望・2026-12-12「どのあれでも上限なしのやつもつけてほしい」）。
// 2026-12-17（見た目の統一）から、1日の上限の欄はどれも数字を自由に入れる欄（古文・漢文の「復習/日」と同じ入れ方）。
// 空欄は上限なしで、値は 9999（前の選ぶ欄の「上限なし」と同じ値なので、前に選んだ値はそのまま読める）。初めの値は今までどおり10
const pages = ['kobun330/index.html', 'wabun/index.html', 'chiri/index.html', 'ichimon/index.html'];

/** ページの中の、欄の数字を読む部分（NOLIM・limOf・readLim）を取り出して動かす */
function limFns(html: string) {
  const src = html.match(/const NOLIM = 9999;[\s\S]*?\n}\n/);
  expect(src).not.toBeNull();
  return new Function(src![0] + 'return { NOLIM, limOf, readLim };')() as {
    NOLIM: number;
    limOf: (v: unknown, d: number) => number;
    readLim: (el: { value: string }) => number;
  };
}

describe('1日の上限の欄（新規/日など）', () => {
  for (const p of pages) {
    it(p, () => {
      const html = fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
      expect(html).toMatch(/<input id="newper" type="text" inputmode="numeric"[^>]*placeholder="上限なし">/);
      expect(html).not.toContain('<select id="newper">');
      expect(html).toMatch(/const newLimit = dk => limOf\(NEWPER\[[^\]]+\], 10\);/);
      const { NOLIM, limOf, readLim } = limFns(html);
      expect(NOLIM).toBe(9999);
      // 読み方：空欄・数字なしは上限なし。全角の数字も読む。0 は 0。大きすぎる数は上限なし
      expect(readLim({ value: '' })).toBe(9999);
      expect(readLim({ value: 'なし' })).toBe(9999);
      expect(readLim({ value: '２０' })).toBe(20);
      expect(readLim({ value: ' 15枚' })).toBe(15);
      expect(readLim({ value: '0' })).toBe(0);
      expect(readLim({ value: '120000' })).toBe(9999);
      // 覚えた値：入っていなければ初めの値、0 はそのまま 0（前は 0 が初めの値に戻っていた）
      expect(limOf(undefined, 10)).toBe(10);
      expect(limOf(0, 10)).toBe(0);
      expect(limOf(9999, 10)).toBe(9999);
      expect(limOf('20', 10)).toBe(10);
    });
  }
  it('古文・漢文の使っていなかった「定着済み/日」の欄はない（和文英訳だけ）', () => {
    expect(fs.readFileSync(new URL('../kobun330/index.html', import.meta.url), 'utf8')).not.toContain('id="solidper"');
    expect(fs.readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8')).toContain('<input id="solidper"');
  });
  it('地理・一問一答にも「復習/日」と「上限」の行がある（古文・漢文と同じ）', () => {
    for (const p of ['chiri/index.html', 'ichimon/index.html', 'kobun330/index.html']) {
      const html = fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
      expect(html, p).toContain('<input id="revper"');
      expect(html, p).toMatch(/<div class="filters">[\s\S]*id="secRow"[\s\S]*id="revSecRow"[\s\S]*<\/div>\n  <\/div>/);
    }
  });
});
