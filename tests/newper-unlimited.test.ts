import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

// 暗記カードの「新規/日」に「上限なし」を選べる（本人の希望・2026-12-12「どのあれでも上限なしのやつもつけてほしい」）。
// 値は 9999（「定着済み/日」「復習/日」の上限なしと同じ）。選んだ値は今までどおり localStorage に残る
const pages = ['kobun330/index.html', 'wabun/index.html', 'chiri/index.html', 'ichimon/index.html'];

describe('「新規/日」の上限なし', () => {
  for (const p of pages) {
    it(p, () => {
      const html = fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
      const sel = html.match(/<select id="newper">([\s\S]*?)<\/select>/);
      expect(sel).not.toBeNull();
      expect(sel![1]).toContain('<option value="9999">上限なし</option>');
      expect(sel![1]).toContain('<option selected>10</option>');   // 初めの値は今までどおり10
    });
  }
});
