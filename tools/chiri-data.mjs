#!/usr/bin/env node
// 地理 一問一答カード（chiri/）のカードのデータを暗号化・復号する（docs/CHIRI.md）。
//
// 「地理プリント一問一答」は授業のプリントの問題と答えなので、公開リポジトリに平文で置かず、
// public/chiri/data.bin に AES-256-GCM で暗号化して置く。鍵はリポジトリに入れない。
//
//   CHIRI_KEY=... node tools/chiri-data.mjs unpack <フォルダ>   data.bin の中身をフォルダに書き出す
//   CHIRI_KEY=... node tools/chiri-data.mjs pack <フォルダ>     フォルダの中身から data.bin を作り直す
//   node tools/chiri-data.mjs newkey                           新しい鍵を作る（最初の1回だけ）
//
// 鍵は環境変数 CHIRI_KEY、なければ CHIRI_KEY_FILE（既定はリポジトリの1つ上の .chiri-key）から読む。
//
// フォルダの中身
//   chiri-data.json  デッキとカード（{decks: [{key, name, label?, parent?, group, cards}]}）
//   maps.json        白地図・印・地名（{regions, items}）
//
// data.bin の形：先頭12バイトが IV、残りが gzip した JSON {v: 1, data, maps} の暗号文（認証タグつき）

import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const subtle = webcrypto.subtle;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.CHIRI_BIN || path.join(ROOT, 'public', 'chiri', 'data.bin');

function keyText() {
  if (process.env.CHIRI_KEY) return process.env.CHIRI_KEY.trim();
  const file = process.env.CHIRI_KEY_FILE || path.join(ROOT, '..', '.chiri-key');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  throw new Error('鍵がありません。環境変数 CHIRI_KEY か、鍵のファイル（CHIRI_KEY_FILE、既定は ../.chiri-key）を用意してください');
}

async function key(usage) {
  const raw = Buffer.from(keyText(), 'base64url');
  if (raw.length !== 32) throw new Error('鍵の長さが違います');
  return subtle.importKey('raw', raw, 'AES-GCM', false, [usage]);
}

/** data.bin を開いて {v, data, maps} を返す */
export async function openBin(bin = BIN) {
  const buf = fs.readFileSync(bin);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, await key('decrypt'), buf.subarray(12));
  return JSON.parse(gunzipSync(Buffer.from(plain)).toString('utf8'));
}

/** カードの形を確かめる（壊れたデータを公開しないように） */
export function check(data, maps) {
  if (!data || !Array.isArray(data.decks) || !data.decks.length) throw new Error('chiri-data.json に decks がありません');
  const ids = new Set();
  for (const d of data.decks) {
    if (typeof d.key !== 'string' || typeof d.name !== 'string' || !Array.isArray(d.cards)) throw new Error('デッキの形が違います: ' + d.key);
    for (const c of d.cards) {
      if (typeof c.id !== 'string' || typeof c.q !== 'string' || typeof c.a !== 'string') throw new Error('カードの形が違います: ' + c.id);
      if (ids.has(c.id)) throw new Error('カードIDが重なっています: ' + c.id);
      ids.add(c.id);
      if (c.ss && (!Array.isArray(c.ss) || c.ss.length < 2)) throw new Error('ss は2つ以上の項目のリストにします: ' + c.id);
      for (const f of ['map', 'lmap']) {   // lmap：国の特徴の表に出す国の位置の地図
        const it = c[f] && maps.items && maps.items[c[f]];
        if (c[f] && !it) throw new Error('地図がありません: ' + c.id + ' → ' + c[f]);
        if (it && !(maps.regions && maps.regions[it.r])) throw new Error('白地図がありません: ' + c[f] + ' → ' + it.r);
        if (it && it.b && !(maps.items[it.b] && maps.items[it.b].r === it.r)) throw new Error('先に描く地図がありません: ' + c[f] + ' → ' + it.b);
      }
    }
  }
  return ids.size;
}

async function unpack(dir) {
  const b = await openBin();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'chiri-data.json'), JSON.stringify(b.data, null, 1));
  fs.writeFileSync(path.join(dir, 'maps.json'), JSON.stringify(b.maps));
  console.log(`書き出しました: ${dir}（デッキ ${b.data.decks.length}、カード ${b.data.decks.reduce((s, d) => s + d.cards.length, 0)}）`);
}

async function pack(dir) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'chiri-data.json'), 'utf8'));
  const maps = JSON.parse(fs.readFileSync(path.join(dir, 'maps.json'), 'utf8'));
  const n = check(data, maps);
  const zipped = gzipSync(Buffer.from(JSON.stringify({ v: 1, data, maps }), 'utf8'), { level: 9 });
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, await key('encrypt'), zipped);
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  fs.writeFileSync(BIN, Buffer.concat([Buffer.from(iv), Buffer.from(ct)]));
  console.log(`作りました: ${BIN}（${fs.statSync(BIN).size} バイト、デッキ ${data.decks.length}、カード ${n}）`);
}

const [cmd, dir] = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === 'newkey') console.log(Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url'));
  else if (cmd === 'unpack' && dir) await unpack(dir);
  else if (cmd === 'pack' && dir) await pack(dir);
  else {
    console.error('使い方: node tools/chiri-data.mjs unpack|pack <フォルダ> ／ newkey');
    process.exit(1);
  }
}
