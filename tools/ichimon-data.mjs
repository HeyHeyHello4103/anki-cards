#!/usr/bin/env node
// 共通テスト 一問一答カード（ichimon/）のカードのデータを暗号化・復号する（docs/ICHIMON.md）。
//
// 中身は共通テスト過去問演習の「判断の根拠」とそこから作ったカードなので、公開リポジトリに平文で置かず、
// public/ichimon/data.bin に暗号化して置く。形（KKE1）と鍵は共通テスト過去問演習・受験の羅針盤と同じ
// （tools/kke1.mjs。ブラウザ側の復号は src/rashinban/kke1.ts）。
//
//   node tools/ichimon-data.mjs unpack <フォルダ>   data.bin の中身をフォルダに書き出す（data.json）
//   node tools/ichimon-data.mjs pack <フォルダ>     フォルダの data.json から data.bin を作り直す（形を確かめてから）
//
// 鍵：環境変数 ICHIMON_KEY_FILE、なければ RASHINBAN_KEY_FILE のファイル（既定は隣のクローンの ../kyotsu-kakomon/.kakomon-key）。
// 鍵はリポジトリに入れない。書き出したフォルダ（平文）もリポジトリに入れず、終わったら消す。
//
// data.json の形：{v: 1, decks: [{key, name, group, cards: [...], skips: [...]}]}
//   cards  {id, q, a, sec, sheet, ex, qn, n?, ss?, src?, k?}
//          id は記録のキー（問題ID_g番号_何枚目。変えると記録が読めなくなる）。q 表、a 裏、n メモ、
//          ss 答えが2つ以上なら1つずつ○×（順番を入れかえると答えごとの記録がずれる）、sec 区分（分野）、
//          sheet カードの上の行（例：2026 本試 第1問 問1）、ex 回（2026 本試）、qn 問題（第1問 問1）、src 元の判断の根拠、k 根拠のキー
//   skips  カードにしなかった根拠 {k, ex, qn, sec, src, why}（一覧のいちばん下に出す）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptFile, encryptFile, keyBytes } from './kke1.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.ICHIMON_BIN || path.join(ROOT, 'public', 'ichimon', 'data.bin');
/** IV を決めるときのパス（暗号化の結果を毎回同じにするため。変えると data.bin 全体が差分に出る） */
const REL = 'ichimon/data.json';

function key() {
  const f = process.env.ICHIMON_KEY_FILE || process.env.RASHINBAN_KEY_FILE || path.join(ROOT, '..', 'kyotsu-kakomon', '.kakomon-key');
  if (!fs.existsSync(f)) throw new Error(`鍵のファイルがありません: ${f}（ICHIMON_KEY_FILE で指定できます）`);
  return keyBytes(fs.readFileSync(f, 'utf8'));
}

const str = (v) => typeof v === 'string' && v.length > 0;

/** カードの形を確かめる（壊れたデータを公開しないように）。カードの枚数を返す */
export function check(data) {
  if (!data || !Array.isArray(data.decks) || !data.decks.length) throw new Error('decks が空です');
  const keys = new Set(), ids = new Set();
  let n = 0;
  for (const d of data.decks) {
    if (!d || !str(d.key) || !str(d.name) || !str(d.group)) throw new Error('デッキの key・name・group がありません: ' + JSON.stringify(d && d.key));
    if (keys.has(d.key)) throw new Error('デッキの key が重なっています: ' + d.key);
    keys.add(d.key);
    if (!Array.isArray(d.cards) || !d.cards.length) throw new Error('カードがありません: ' + d.key);
    for (const c of d.cards) {
      if (!c || !str(c.id) || !/^[A-Za-z0-9_-]+$/.test(c.id)) throw new Error('カードIDの形が違います（英数字と _ - だけ）: ' + JSON.stringify(c && c.id));
      if (ids.has(c.id)) throw new Error('カードIDが重なっています: ' + c.id);
      ids.add(c.id);
      for (const f of ['q', 'a', 'sec', 'sheet', 'ex', 'qn']) if (!str(c[f])) throw new Error(`カードの ${f} がありません: ${c.id}`);
      // ss が2つ以上なら答えの面で1つずつ○×をつける。1つだけの ss は作らない（ふつうの1枚にする）
      if (c.ss !== undefined && (!Array.isArray(c.ss) || c.ss.length < 2 || !c.ss.every(str))) throw new Error('ss は2つ以上の答えのリストにします: ' + c.id);
      n++;
    }
    if (d.skips !== undefined) {
      if (!Array.isArray(d.skips)) throw new Error('skips はリストにします: ' + d.key);
      for (const x of d.skips) if (!x || !str(x.k) || !str(x.src) || !str(x.why) || !str(x.sec)) throw new Error('カードにしなかった根拠の形が違います: ' + JSON.stringify(x && x.k));
    }
  }
  return n;
}

/** data.bin を開いて {v, decks} を返す */
export function openBin(bin = BIN) {
  return JSON.parse(decryptFile(key(), fs.readFileSync(bin)).toString('utf8'));
}

function unpack(dir) {
  const b = openBin();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(b, null, 1));
  console.log(`書き出しました: ${dir}（デッキ ${b.decks.length}、カード ${check(b)}）`);
}

function pack(dir) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const n = check(data);
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  fs.writeFileSync(BIN, encryptFile(key(), REL, Buffer.from(JSON.stringify({ v: 1, decks: data.decks }), 'utf8')));
  console.log(`作りました: ${BIN}（${fs.statSync(BIN).size} バイト、デッキ ${data.decks.length}、カード ${n}）`);
}

const [cmd, dir] = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === 'unpack' && dir) unpack(dir);
  else if (cmd === 'pack' && dir) pack(dir);
  else {
    console.error('使い方: node tools/ichimon-data.mjs unpack|pack <フォルダ>');
    process.exit(1);
  }
}
