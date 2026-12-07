import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
// @ts-expect-error 型のない Node 用のツール
import { encryptFile } from '../tools/kke1.mjs';
// @ts-expect-error 型のない Node 用のツール
import { buildPage } from '../tools/rashinban-sync.mjs';
import { decrypt, importKey } from '../src/rashinban/kke1';
import { encPath, holdImages, isDataPath } from '../src/rashinban/run';

const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('受験の羅針盤：暗号化と復号', () => {
  const raw = randomBytes(32);
  const b64 = raw.toString('base64');

  it('JSON（gzip してから暗号化）をブラウザ側で開ける', async () => {
    const text = JSON.stringify({ items: [{ id: 'todai-2024-1', title: '東大 2024 第1問　∫ と $x^2$' }] });
    const enc: Buffer = encryptFile(raw, 'data/index.json', Buffer.from(text));
    expect(enc[4]).toBe(1);
    const out = await decrypt(await importKey(b64), ab(enc));
    expect(new TextDecoder().decode(out)).toBe(text);
  });

  it('画像はそのまま暗号化して、同じバイト列に戻る', async () => {
    const png = randomBytes(5000);
    const enc: Buffer = encryptFile(raw, 'data/img/a-1.png', png);
    expect(enc[4]).toBe(0);
    const out = await decrypt(await importKey(b64), ab(enc));
    expect(Buffer.from(out).equals(png)).toBe(true);
  });

  it('鍵が違えば開けない', async () => {
    const enc: Buffer = encryptFile(raw, 'data/index.json', Buffer.from('{}'));
    const other = await importKey(randomBytes(32).toString('base64'));
    await expect(decrypt(other, ab(enc))).rejects.toThrow();
  });

  it('同じ中身なら同じ結果（変わったファイルだけが差分に出る）', () => {
    const a: Buffer = encryptFile(raw, 'data/items/x.json', Buffer.from('{"a":1}'));
    const b: Buffer = encryptFile(raw, 'data/items/x.json', Buffer.from('{"a":1}'));
    expect(a.equals(b)).toBe(true);
  });
});

describe('受験の羅針盤：データの場所と図', () => {
  it('data/… だけを暗号化した場所に読み替える', () => {
    expect(isDataPath('data/index.json')).toBe(true);
    expect(isDataPath('data/bundles/todaimath.json')).toBe(true);
    expect(isDataPath('data/../secret.json')).toBe(false);
    expect(isDataPath('https://example.com/data/x.json')).toBe(false);
    expect(encPath('data/items/todai-2024-1.json')).toBe('enc/data/items/todai-2024-1.json.bin');
  });

  it('図の src="data/…" だけを預かり、data: の図や文はそのまま', () => {
    const svg = '<img class="fig" alt="図" src="data:image/svg+xml;charset=utf-8,%3Csvg%3E">';
    const png = '<img class="fig" alt="東大 2024 第1問の画像" src="data/img/todai-2024-1-1.png" loading="lazy">';
    const r = holdImages('<p>src="data/x" と書いた文</p>' + svg + png);
    expect(r.held).toBe(true);
    expect(r.html).toContain(svg);
    expect(r.html).toContain('data-rsrc="data/img/todai-2024-1-1.png"');
    expect(r.html).not.toContain(' src="data/img/');
    expect(r.html).toContain('<p>src="data/x" と書いた文</p>');
    expect(holdImages(svg).held).toBe(false);
  });
});

describe('受験の羅針盤：ページの作り直し', () => {
  const art = [
    '<!doctype html><html><head><meta charset=utf8></head><body>',
    '<!DOCTYPE html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>受験の羅針盤</title>',
    '<script>window.MathJax = {};</script>',
    '</head>',
    '<body>',
    '<div class="wrap" id="app"></div>',
    '<script>',
    "(function () { fetch('data/index.json'); })();",
    '</script>',
    '</body>',
    '</html>',
    '',
    '</body></html>',
  ].join('\n');

  it('前後に付いた行を落とし、本体の script を後から動かす形にする', () => {
    const { html, sum } = buildPage(Buffer.from(art));
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
    expect(html).not.toContain('charset=utf8');
    expect(html).toContain('<script type="module" src="/src/rashinban/bridge.ts"></script>');
    // 表示の明るさ（勉強ホームと共通の kk:theme）を先頭で当てる
    expect(html).toContain("localStorage.getItem('kk:theme')");
    // タブとホーム画面のアイコン（public/rashinban-icon.svg）
    expect(html).toContain('<link rel="icon" href="../rashinban-icon.svg" type="image/svg+xml">');
    expect(html).toContain('<script type="text/x-rashinban" id="rashinban-main">');
    expect(html).toContain('<script>window.MathJax = {};</script>');
    expect(html).toContain(`sha256 ${sum}`);
    // サイトの色の上書きは、ページの <style> より後ろ（</head> の直前）
    expect(html.indexOf('<style id="site-colors">')).toBeGreaterThan(html.indexOf('<script>window.MathJax'));
    expect(html).toMatch(/<style id="site-colors">[\s\S]*<\/style>\n<\/head>/);
  });

  it('本体の script が1つでなければ止める', () => {
    const two = art.replace('</body>\n</html>', '<script>x()</script>\n</body>\n</html>');
    expect(() => buildPage(Buffer.from(two))).toThrow();
  });
});
