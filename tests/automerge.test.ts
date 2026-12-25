import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error 型のない Node 用のスクリプト
import { manualFiles, patternOf } from '../.github/automerge-check.mjs';

const list = readFileSync(new URL('../.github/automerge-manual.txt', import.meta.url), 'utf8');

describe('自動マージ：手でマージするファイルの判定', () => {
  it('画面やページ本体・データは自動でマージしてよい', () => {
    expect(
      manualFiles(
        ['src/pages/Portal.tsx', 'src/styles.css', 'wabun/index.html', 'public/wabun/data.bin', 'rashinban/index.html', 'public/rashinban/enc/data/index.json.bin', 'docs/RASHINBAN.md', 'chiri/index.html', 'public/chiri/data.bin', 'docs/CHIRI.md', 'kobun330/index.html', 'public/kobun330/data.bin', 'docs/KOBUN330.md'],
        list,
      ),
    ).toEqual([]);
  });

  it('ルール・記録の保存・鍵・依存パッケージ・この仕組みは手でマージする', () => {
    const files = ['firestore.rules', 'src/lib/sync.ts', 'src/wabun/bridge.ts', 'src/chiri/bridge.ts', 'tools/chiri-data.mjs', 'src/kobun330/bridge.ts', 'tools/kobun330-data.mjs', 'src/lib/homeLayout.ts', 'src/lib/homeGoals.ts', 'src/rashinban/kke1.ts', 'src/ichimon/bridge.ts', 'tools/ichimon-data.mjs', 'src/listen/bridge.ts', 'src/listen/sync.ts', 'tools/listen-data.mjs', 'tools/listen-admin-key.mjs', 'src/today/store.ts', 'src/kakoset/store.ts', 'src/machigai/store.ts', 'package-lock.json', '.github/workflows/deploy.yml', '.github/automerge-manual.txt'];
    expect(manualFiles(files, list)).toEqual(files);
  });

  it('ページを開く部分で共通の処理（記録の保存先と鍵）も手でマージする', () => {
    const files = ['src/lib/bridgeCommon.ts', 'src/lib/kke1CardPage.ts'];
    expect(manualFiles(files, list)).toEqual(files);
  });

  it('一覧の書き方：/ で終わるものはその中すべて、* は / を含まない', () => {
    expect(patternOf('.github/').test('.github/workflows/x.yml')).toBe(true);
    expect(patternOf('src/*.ts').test('src/a.ts')).toBe(true);
    expect(patternOf('src/*.ts').test('src/lib/a.ts')).toBe(false);
    expect(patternOf('firestore.rules').test('firestore.rules.bak')).toBe(false);
    expect(patternOf('  # コメントだけ')).toBe(null);
  });
});
