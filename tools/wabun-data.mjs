#!/usr/bin/env node
// 和文英訳 復習カード（wabun/）のカードのデータを暗号化・復号する。
//
// カードの中身（本や問題集の文・模範解答）は公開リポジトリに平文で置かないため、
// public/wabun/data.bin に AES-256-GCM で暗号化して置く。鍵はリポジトリに入れない（docs/WABUN.md）。
//
//   WABUN_KEY=... node tools/wabun-data.mjs unpack <フォルダ>   data.bin の中身をフォルダに書き出す
//   WABUN_KEY=... node tools/wabun-data.mjs pack <フォルダ>     フォルダの中身から data.bin を作り直す
//   node tools/wabun-data.mjs newkey                           新しい鍵を作る（最初の1回だけ）
//
// フォルダの中身
//   decks.json   和文英訳のデッキ（ページの DECKS）
//   cz.json      東大過去問・自由英作文の穴埋めの空所（ページの CZ）
//   files/*.json ページが読むファイル（juku-decks.json・juku-seed.json・teppeki.json・teppeki-s1.json）。中身はそのまま渡す
//
// data.bin の形：先頭12バイトが IV、残りが gzip した JSON {v, decks, cz, files:{名前: 文字列}} の暗号文（認証タグつき）

import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const subtle = webcrypto.subtle;
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'wabun', 'data.bin');

async function key(usage) {
  const k = process.env.WABUN_KEY;
  if (!k) throw new Error('環境変数 WABUN_KEY に鍵を入れてください');
  const raw = Buffer.from(k, 'base64url');
  if (raw.length !== 32) throw new Error('鍵の長さが違います');
  return subtle.importKey('raw', raw, 'AES-GCM', false, [usage]);
}

async function unpack(dir) {
  const bin = fs.readFileSync(BIN);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: bin.subarray(0, 12) }, await key('decrypt'), bin.subarray(12));
  const b = JSON.parse(gunzipSync(Buffer.from(plain)).toString('utf8'));
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'decks.json'), JSON.stringify(b.decks, null, 1));
  fs.writeFileSync(path.join(dir, 'cz.json'), JSON.stringify(b.cz, null, 1));
  for (const [name, text] of Object.entries(b.files)) fs.writeFileSync(path.join(dir, 'files', name), text);
  console.log(`書き出しました: ${dir}（デッキ ${b.decks.length}、ファイル ${Object.keys(b.files).length}）`);
}

async function pack(dir) {
  const decks = JSON.parse(fs.readFileSync(path.join(dir, 'decks.json'), 'utf8'));
  const cz = JSON.parse(fs.readFileSync(path.join(dir, 'cz.json'), 'utf8'));
  const files = {};
  for (const name of fs.readdirSync(path.join(dir, 'files')).sort()) {
    const text = fs.readFileSync(path.join(dir, 'files', name), 'utf8');
    JSON.parse(text); // 壊れた JSON を入れないように確かめる
    files[name] = text;
  }
  const zipped = gzipSync(Buffer.from(JSON.stringify({ v: 1, decks, cz, files }), 'utf8'), { level: 9 });
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, await key('encrypt'), zipped);
  fs.writeFileSync(BIN, Buffer.concat([Buffer.from(iv), Buffer.from(ct)]));
  console.log(`作りました: ${BIN}（${fs.statSync(BIN).size} バイト、デッキ ${decks.length}、ファイル ${Object.keys(files).length}）`);
}

const [cmd, dir] = process.argv.slice(2);
if (cmd === 'newkey') console.log(Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url'));
else if (cmd === 'unpack' && dir) await unpack(dir);
else if (cmd === 'pack' && dir) await pack(dir);
else {
  console.error('使い方: node tools/wabun-data.mjs newkey | unpack <フォルダ> | pack <フォルダ>');
  process.exit(1);
}
