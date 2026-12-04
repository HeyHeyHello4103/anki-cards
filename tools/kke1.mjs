// 暗号化（Node 用）。共通テスト過去問演習（kyotsu-kakomon）の tools/enc-lib.mjs と同じ形・同じ鍵。ブラウザ側の復号は src/rashinban/kke1.ts。
//
// 暗号化したファイルの形：
//   0〜3   "KKE1"（目印）
//   4      flags（1 = 中身を gzip してから暗号化した）
//   5〜16  IV（12バイト）
//   17〜   AES-256-GCM の暗号文と認証タグ（16バイト）
//
// IV は「鍵・パス・中身」から HMAC で決める。同じファイルを何度暗号化しても同じ結果になるので、
// 作り直しても変わったファイルだけが Git の差分に出る（中身が違えば IV も違う）。
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

export const MAGIC = Buffer.from('KKE1');
export const FLAG_GZIP = 1;

export function newKey() {
  return randomBytes(32).toString('base64');
}

export function keyBytes(b64) {
  const k = Buffer.from(String(b64).trim(), 'base64');
  if (k.length !== 32) throw new Error('鍵は32バイト（base64で44文字）にしてください');
  return k;
}

/** rel はリポジトリ内の元のパス（例：img/c2024m.webp）。JSON は gzip してから暗号化する */
export function encryptFile(key, rel, plain) {
  const flags = rel.endsWith('.json') ? FLAG_GZIP : 0;
  const body = flags & FLAG_GZIP ? gzipSync(plain, { level: 9 }) : Buffer.from(plain);
  const iv = createHmac('sha256', key)
    .update(`iv\0${rel}\0${flags}\0`)
    .update(body)
    .digest()
    .subarray(0, 12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(body), c.final(), c.getAuthTag()]);
  return Buffer.concat([MAGIC, Buffer.from([flags]), iv, enc]);
}

export function decryptFile(key, data) {
  const buf = Buffer.from(data);
  if (!buf.subarray(0, 4).equals(MAGIC)) throw new Error('暗号化したファイルではありません');
  const flags = buf[4];
  const iv = buf.subarray(5, 17);
  const tag = buf.subarray(buf.length - 16);
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  const body = Buffer.concat([d.update(buf.subarray(17, buf.length - 16)), d.final()]);
  return flags & FLAG_GZIP ? gunzipSync(body) : body;
}
