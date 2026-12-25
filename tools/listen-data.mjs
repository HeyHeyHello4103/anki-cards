#!/usr/bin/env node
// 東大リスニング（listen/）のデータを暗号化・復号する（docs/LISTEN.md）。
//
// 設問・放送文（東大の入試問題の文字起こし）と音声（入試の音声・市販教材の音声）は、公開リポジトリに平文で置かない。
//   設問・放送文 → このリポジトリの public/listen/data.bin（暗号化）
//   音声        → 別のリポジトリ kyotsu-kakomon-data の enc/listen/audio/<名前>.mp3.bin（暗号化。GitHub Pages は1サイト1GBまでのため）
// 形（KKE1）と鍵は受験の羅針盤・共通テスト過去問演習と同じ（tools/kke1.mjs。ブラウザ側の復号は src/rashinban/kke1.ts）。
//
//   node tools/listen-data.mjs pack <フォルダ>            フォルダの todai-q.json・scripts.json から data.bin を作り直す
//   node tools/listen-data.mjs unpack <フォルダ>          data.bin の中身をフォルダに書き出す
//   node tools/listen-data.mjs audio <音声フォルダ> [出力先]
//        音声フォルダの <年>-3<A|B|C>.mp3・kb/<名前>.mp3・ks/<名前>.mp3 を暗号化して書く
//        （出力先の既定は隣のクローンの ../kyotsu-kakomon-data/enc/listen/audio）。中身が同じなら同じ結果になる
//
// 鍵：環境変数 LISTEN_KEY_FILE、なければ RASHINBAN_KEY_FILE のファイル（既定は隣のクローンの ../kyotsu-kakomon/.kakomon-key）。
// 鍵はリポジトリに入れない。平文のフォルダもリポジトリに入れず、終わったら消す。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptFile, encryptFile, keyBytes } from './kke1.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.LISTEN_BIN || path.join(ROOT, 'public', 'listen', 'data.bin');
/** IV を決めるときのパス（変えると全体が差分に出る） */
const REL = 'listen/data.json';
const AUDIO_OUT = path.join(ROOT, '..', 'kyotsu-kakomon-data', 'enc', 'listen', 'audio');
/** 音声の名前：東大は 2001-3A、キムタツは kb/1-A・kb/Ex-1、キムタツSuper は ks/1-A（ページの url() と同じ） */
export const AUDIO_NAME = /^(?:\d{4}-3[ABC]|kb\/(?:\d{1,2}-[ABC]|Ex-\d)|ks\/\d{1,2}-[ABC])$/;

function key() {
  const f = process.env.LISTEN_KEY_FILE || process.env.RASHINBAN_KEY_FILE || path.join(ROOT, '..', 'kyotsu-kakomon', '.kakomon-key');
  if (!fs.existsSync(f)) throw new Error(`鍵のファイルがありません: ${f}（LISTEN_KEY_FILE で指定できます）`);
  return keyBytes(fs.readFileSync(f, 'utf8'));
}

/** 設問・放送文の形を確かめる（壊れたデータを公開しないように）。回の数を返す */
export function check(q, s) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) throw new Error('todai-q.json は {回: 設問} の形にします');
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('scripts.json は {回: 放送文} の形にします');
  const id = /^\d{4}-3[ABC]$/;
  for (const [k, v] of Object.entries(q)) {
    if (!id.test(k)) throw new Error('設問の回の名前が違います: ' + k);
    if (!v || typeof v.lead !== 'string' || typeof v.body !== 'string') throw new Error('設問の形が違います（lead・body）: ' + k);
    if (v.ms !== undefined && !Array.isArray(v.ms)) throw new Error('マークシート（ms）はリストにします: ' + k);
    if (v.key !== undefined && !Array.isArray(v.key)) throw new Error('正解（key）はリストにします: ' + k);
    if (v.ans !== undefined) {
      const ok = Array.isArray(v.ans) && v.ans.length && v.ans.every((a) => Array.isArray(a) && a.length === 2 && typeof a[0] === 'string' && typeof a[1] === 'string' && a[1]);
      if (!ok) throw new Error('解答だけの回（ans）は [[番号, 解答], …] にします: ' + k);
      if (v.ms || v.key) throw new Error('解答だけの回（ans）には ms・key を付けません（設問があるなら ms・key にします）: ' + k);
    }
  }
  for (const [k, v] of Object.entries(s)) {
    if (!id.test(k)) throw new Error('放送文の回の名前が違います: ' + k);
    if (typeof v !== 'string' || !v) throw new Error('放送文が空です: ' + k);
  }
  return { q: Object.keys(q).length, s: Object.keys(s).length };
}

export function openBin(bin = BIN) {
  return JSON.parse(decryptFile(key(), fs.readFileSync(bin)).toString('utf8'));
}

function pack(dir) {
  const q = JSON.parse(fs.readFileSync(path.join(dir, 'todai-q.json'), 'utf8'));
  const s = JSON.parse(fs.readFileSync(path.join(dir, 'scripts.json'), 'utf8'));
  const n = check(q, s);
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  fs.writeFileSync(BIN, encryptFile(key(), REL, Buffer.from(JSON.stringify({ v: 1, q, s }))));
  console.log(`作りました: ${path.relative(ROOT, BIN)}（設問 ${n.q} 回、放送文 ${n.s} 回）`);
}

function unpack(dir) {
  const b = openBin();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'todai-q.json'), JSON.stringify(b.q));
  fs.writeFileSync(path.join(dir, 'scripts.json'), JSON.stringify(b.s));
  console.log(`書き出しました: ${dir}`);
}

/** 音声フォルダの中の mp3 の名前（kb/1-A など、.mp3 を除いたもの）を並べる */
export function audioNames(dir) {
  const out = [];
  const walk = (d, pre) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), pre + e.name + '/');
      else if (e.name.endsWith('.mp3')) out.push(pre + e.name.slice(0, -4));
    }
  };
  walk(dir, '');
  return out.sort();
}

function audio(dir, out = AUDIO_OUT) {
  const k = key();
  const names = audioNames(dir);
  const bad = names.filter((n) => !AUDIO_NAME.test(n));
  if (bad.length) throw new Error('音声の名前が違います: ' + bad.join(', '));
  let changed = 0;
  for (const n of names) {
    const plain = fs.readFileSync(path.join(dir, n + '.mp3'));
    if (plain.length < 1000) throw new Error('音声が短すぎます: ' + n);
    const enc = encryptFile(k, 'listen/audio/' + n + '.mp3', plain);
    const f = path.join(out, n + '.mp3.bin');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(f) && fs.readFileSync(f).equals(enc)) continue;
    fs.writeFileSync(f, enc);
    changed++;
  }
  console.log(`音声 ${names.length} 本（書きかえ ${changed} 本）: ${out}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'pack' && a) pack(a);
  else if (cmd === 'unpack' && a) unpack(a);
  else if (cmd === 'audio' && a) audio(a, b);
  else {
    console.error('使い方: node tools/listen-data.mjs pack|unpack <フォルダ> ／ audio <音声フォルダ> [出力先]');
    process.exit(1);
  }
}
