import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { authMessage } from '../src/pages/Login';

// 言葉のそろい（docs/DESIGN.md「言葉」。2026-12-30）
const root = new URL('..', import.meta.url).pathname;
const walk = (d: string): string[] =>
  fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = [...walk('src').filter((f) => /\.(ts|tsx)$/.test(f)), ...['listen', 'rashinban', 'wabun', 'chiri', 'kobun330', 'ichimon'].map((d) => d + '/index.html')];
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
/** コメントの行を外す */
const code = (f: string) =>
  read(f)
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n');

describe('言葉のそろい', () => {
  it('案内は「電波のよい所で」「ホームでログイン」', () => {
    for (const f of files) {
      expect(code(f), f).not.toMatch(/電波のある/);
      expect(code(f), f).not.toMatch(/勉強ホームでログイン/);
    }
  });
  it('消すときの2回目は「本当に…」', () => {
    for (const f of files) expect(code(f), f).not.toMatch(/もう一度押すと(消|外|答え)/);
    const page = read('listen/index.html');
    for (const s of ['本当に外す', '本当に消す', '本当に解き直す']) expect(page).toContain(`arm(b,'${s}')`);
    expect(code('src/pages/Admin.tsx')).not.toMatch(/\bconfirm\(/);
  });
  it('管理とログインの失敗は、英語の原文を出さない', () => {
    for (const f of files.filter((f) => f.startsWith('src/pages/'))) expect(code(f), f).not.toMatch(/\((e|err) as Error\)\.message|\be\.message\b/);
    expect(authMessage({ code: 'auth/internal-error', message: 'Firebase: Error (auth/internal-error).' })).toBe(
      'ログインできませんでした：うまくいきませんでした。しばらくしてからもう一度試してください。',
    );
    expect(authMessage({ code: 'auth/network-request-failed' })).toMatch(/通信できませんでした/);
  });
});
