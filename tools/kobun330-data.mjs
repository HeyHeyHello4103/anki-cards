#!/usr/bin/env node
// 古文・漢文 復習カード（kobun330/。古文単語330と精選漢文）のカードのデータを暗号化・復号する（docs/KOBUN330.md）。
//
// 中身は本（古文単語330）の文字起こしなので、公開リポジトリに平文で置かず、public/kobun330/data.bin に暗号化して置く。
// 形（KKE1）と鍵は受験の羅針盤・共通テスト過去問演習と同じ（tools/kke1.mjs。ブラウザ側の復号は src/rashinban/kke1.ts）。
//
//   node tools/kobun330-data.mjs unpack <フォルダ>   data.bin の中身をフォルダに書き出す（words.json・furoku.json・kanbun.json）
//   node tools/kobun330-data.mjs pack <フォルダ>     フォルダの中身から data.bin を作り直す（形を確かめてから）
//
// 鍵：環境変数 KOBUN330_KEY_FILE、なければ RASHINBAN_KEY_FILE のファイル（既定は隣のクローンの ../kyotsu-kakomon/.kakomon-key）。
// 鍵はリポジトリに入れない。書き出したフォルダ（平文）もリポジトリに入れず、終わったら消す。
//
// フォルダの中身
//   words.json   見出し語330語（{n, w, k, p, c, s, m, e, r, x}。n は本の番号、c は章、m は意味、e は例文、r は関連語、x は関連語の例文）
//   furoku.json  付録（和歌の修辞・古文常識）のカード（{id, sec, h, ...}）
//   kanbun.json  精選漢文のカード（{k: 句形, y: 重要語, g: 語句, f: 基礎}。なければ入れない）
//
// data.bin の中身：gzip した JSON {v: 1, words, furoku, kanbun} を KKE1 で暗号化したもの

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptFile, encryptFile, keyBytes } from './kke1.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.KOBUN330_BIN || path.join(ROOT, 'public', 'kobun330', 'data.bin');
/** IV を決めるときのパス（暗号化の結果を毎回同じにするため。変えると data.bin 全体が差分に出る） */
const REL = 'kobun330/data.json';

function key() {
  const f = process.env.KOBUN330_KEY_FILE || process.env.RASHINBAN_KEY_FILE || path.join(ROOT, '..', 'kyotsu-kakomon', '.kakomon-key');
  if (!fs.existsSync(f)) throw new Error(`鍵のファイルがありません: ${f}（KOBUN330_KEY_FILE で指定できます）`);
  return keyBytes(fs.readFileSync(f, 'utf8'));
}

/** カードの形を確かめる（壊れたデータを公開しないように）。見出し語と付録の枚数を返す */
export function check(words, furoku) {
  if (!Array.isArray(words) || !words.length) throw new Error('words.json が空です');
  const nums = new Set();
  for (const w of words) {
    if (!Number.isInteger(w.n) || w.n < 1) throw new Error('番号（n）の形が違います: ' + JSON.stringify(w.w));
    if (nums.has(w.n)) throw new Error('番号が重なっています: No.' + w.n);
    nums.add(w.n);
    if (typeof w.w !== 'string' || !w.w) throw new Error('見出し語（w）がありません: No.' + w.n);
    if (!Number.isInteger(w.c) || w.c < 1 || w.c > 5) throw new Error('章（c）は1〜5にします: No.' + w.n);
    if (!Array.isArray(w.m) || !w.m.length) throw new Error('意味（m）がありません: No.' + w.n);
    if (!Array.isArray(w.e) || !Array.isArray(w.r) || !Array.isArray(w.x)) throw new Error('例文・関連語（e・r・x）はリストにします: No.' + w.n);
    for (const e of w.e) if (!Array.isArray(e) || e.length < 4) throw new Error('例文の形が違います: No.' + w.n);
    for (const r of w.r) if (!Array.isArray(r) || r.length < 5 || !Array.isArray(r[3])) throw new Error('関連語の形が違います: No.' + w.n);
    for (const x of w.x) if (!Array.isArray(x) || !Number.isInteger(x[0]) || x[0] < 0 || x[0] >= w.r.length) throw new Error('関連語の例文の形が違います: No.' + w.n);
  }
  if (!Array.isArray(furoku)) throw new Error('furoku.json はカードのリストにします');
  const ids = new Set();
  for (const c of furoku) {
    if (!c || typeof c.id !== 'string' || !c.id.startsWith('k330-fu-')) throw new Error('付録のカードID（k330-fu-…）の形が違います: ' + JSON.stringify(c && c.id));
    if (ids.has(c.id)) throw new Error('付録のカードIDが重なっています: ' + c.id);
    ids.add(c.id);
    if (typeof c.h !== 'string' || typeof c.sec !== 'string') throw new Error('付録のカードの形が違います: ' + c.id);
    // ss が2つ以上なら答えの面で1つずつ○×をつける（1つならふつうの1枚と同じ）。項目の順番を入れかえると、項目ごとの記録がずれる
    if (c.ss !== undefined && !Array.isArray(c.ss)) throw new Error('ss はリストにします: ' + c.id);
  }
  return { words: nums.size, furoku: ids.size };
}

/**
 * 精選漢文のカードの形を確かめる。句形・重要語・語句・基礎の枚数を返す。
 * 番号（句形の n・重要語の n）と語句・基礎の id は記録のキー（kb-001・kb-y01・kb-g-…・kb-f-…）になるので、変えると記録が読めなくなる。
 * 例文（x）と答え（ss・重要語の r）の順番を入れかえると、例文のカードIDと答えごとの記録がずれる
 */
export function checkKanbun(kb) {
  if (!kb || typeof kb !== 'object') throw new Error('kanbun.json の形が違います');
  for (const part of ['k', 'y', 'g', 'f']) if (!Array.isArray(kb[part]) || !kb[part].length) throw new Error(`kanbun.json の ${part} が空です`);
  const once = (set, v, what) => {
    if (set.has(v)) throw new Error(what + 'が重なっています: ' + v);
    set.add(v);
  };
  const ex = (x, at) => {
    if (!x || typeof x.e !== 'string' || typeof x.d !== 'string' || typeof x.j !== 'string' || typeof x.s !== 'string') throw new Error('例文の形が違います: ' + at);
  };
  const kn = new Set();
  for (const k of kb.k) {
    if (typeof k.n !== 'string' || !/^\d+[a-z]?(r\d+)?$/.test(k.n)) throw new Error('句形の番号（n）の形が違います: ' + JSON.stringify(k.n));
    once(kn, k.n, '句形の番号');
    for (const f of ['sec', 'p', 'y', 'k', 'm']) if (typeof k[f] !== 'string' || !k[f]) throw new Error(`句形の ${f} がありません: ${k.n}`);
    if (k.x !== undefined && !Array.isArray(k.x)) throw new Error('句形の例文（x）はリストにします: ' + k.n);
    (k.x || []).forEach((x) => ex(x, '句形' + k.n));
  }
  const yn = new Set();
  for (const y of kb.y) {
    if (typeof y.n !== 'string' || !/^\d+$/.test(y.n)) throw new Error('重要語の番号（n）の形が違います: ' + JSON.stringify(y.ch));
    once(yn, y.n, '重要語の番号');
    if (typeof y.ch !== 'string' || !y.ch || typeof y.sec !== 'string') throw new Error('重要語の字・区分がありません: No.' + y.n);
    if (!Array.isArray(y.r) || !y.r.length || y.r.some((r) => !Array.isArray(r) || r.length < 2)) throw new Error('重要語の読みと意味（r）の形が違います: No.' + y.n);
    for (const x of y.x || []) {
      if (!Number.isInteger(x.i) || x.i < 1 || x.i > y.r.length) throw new Error('重要語の例文の用法（i）が範囲外です: No.' + y.n);
      ex(x, '重要語No.' + y.n);
    }
  }
  const ids = new Set();
  for (const g of kb.g) {
    if (typeof g.id !== 'string' || !g.id) throw new Error('語句のIDがありません: ' + JSON.stringify(g.w));
    once(ids, 'g-' + g.id, '語句のID');
    if (typeof g.sec !== 'string' || typeof g.w !== 'string' || typeof g.q !== 'string' || !Array.isArray(g.ss) || !g.ss.length) throw new Error('語句の形が違います: ' + g.id);
  }
  for (const f of kb.f) {
    if (typeof f.id !== 'string' || !f.id) throw new Error('基礎のIDがありません');
    once(ids, 'f-' + f.id, '基礎のID');
    if (typeof f.sec !== 'string' || typeof f.p !== 'string' || typeof f.q !== 'string') throw new Error('基礎の形が違います: ' + f.id);
    if (f.ss !== undefined && !Array.isArray(f.ss)) throw new Error('ss はリストにします: ' + f.id);
  }
  return { k: kb.k.length, y: kb.y.length, g: kb.g.length, f: kb.f.length };
}

/** data.bin を開いて {v, words, furoku, kanbun} を返す */
export function openBin(bin = BIN) {
  return JSON.parse(decryptFile(key(), fs.readFileSync(bin)).toString('utf8'));
}

function unpack(dir) {
  const b = openBin();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'words.json'), JSON.stringify(b.words));
  fs.writeFileSync(path.join(dir, 'furoku.json'), JSON.stringify(b.furoku, null, 1));
  if (b.kanbun) fs.writeFileSync(path.join(dir, 'kanbun.json'), JSON.stringify(b.kanbun, null, 1));
  console.log(`書き出しました: ${dir}（見出し語 ${b.words.length}、付録 ${b.furoku.length}${b.kanbun ? '、精選漢文' : ''}）`);
}

function pack(dir) {
  const words = JSON.parse(fs.readFileSync(path.join(dir, 'words.json'), 'utf8'));
  const furoku = JSON.parse(fs.readFileSync(path.join(dir, 'furoku.json'), 'utf8'));
  const n = check(words, furoku);
  const kf = path.join(dir, 'kanbun.json');
  const kanbun = fs.existsSync(kf) ? JSON.parse(fs.readFileSync(kf, 'utf8')) : undefined;
  const kn = kanbun ? checkKanbun(kanbun) : null;
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  fs.writeFileSync(BIN, encryptFile(key(), REL, Buffer.from(JSON.stringify(kanbun ? { v: 1, words, furoku, kanbun } : { v: 1, words, furoku }), 'utf8')));
  console.log(`作りました: ${BIN}（${fs.statSync(BIN).size} バイト、見出し語 ${n.words}、付録 ${n.furoku}` +
    (kn ? `、精選漢文 句形 ${kn.k}・重要語 ${kn.y}・語句 ${kn.g}・基礎 ${kn.f}` : '') + '）');
}

const [cmd, dir] = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === 'unpack' && dir) unpack(dir);
  else if (cmd === 'pack' && dir) pack(dir);
  else {
    console.error('使い方: node tools/kobun330-data.mjs unpack|pack <フォルダ>');
    process.exit(1);
  }
}
