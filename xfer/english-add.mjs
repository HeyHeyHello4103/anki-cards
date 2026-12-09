// 一度きりの受け渡し：英語の過去問175題（暗号化した包み）を、export した作業フォルダに足す。
// node english-add.mjs <包み.bin> <作業フォルダ>   （一時鍵は環境変数 XFER_KEY、16進64文字）
import { createDecipheriv } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [bin, dir] = process.argv.slice(2);
const key = Buffer.from(process.env.XFER_KEY || '', 'hex');
if (key.length !== 32) throw new Error('XFER_KEY がありません');
const u = readFileSync(bin);
const d = createDecipheriv('aes-256-gcm', key, u.subarray(0, 12));
d.setAuthTag(u.subarray(12, 28));
const b = JSON.parse(gunzipSync(Buffer.concat([d.update(u.subarray(28)), d.final()])).toString('utf8'));
const p = join(dir, 'data', 'index.json');
const idx = JSON.parse(readFileSync(p, 'utf8'));
const ids = new Set(b.add.map((a) => a.id));
idx.items = idx.items.filter((it) => !ids.has(it.id)).concat(b.add);
idx.updated = '2026-12-09';
writeFileSync(p, JSON.stringify(idx, null, 1));
mkdirSync(join(dir, 'data', 'items'), { recursive: true });
for (const [name, e] of Object.entries(b.items)) writeFileSync(join(dir, 'data', 'items', name), JSON.stringify(e, null, 1));
console.log(`足しました：${b.add.length} 題（全部で ${idx.items.length} 題）`);
