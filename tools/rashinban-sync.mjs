#!/usr/bin/env node
// 受験の羅針盤（claude.ai のアーティファクト）をサイトのページ rashinban/ に写す。docs/RASHINBAN.md を参照。
//
//   node tools/rashinban-sync.mjs build <フォルダ> [--prune]
//     <フォルダ>/index.html から rashinban/index.html を作り、<フォルダ>/data/** を暗号化して
//     public/rashinban/enc/data/**.bin に書く（中身が同じファイルは同じ結果になるので、変わった分だけが差分に出る）。
//     フォルダに index.html がなければページは作らず、データだけ書く。
//     --prune を付けると、フォルダにないデータ（アーティファクトから消えたもの）の .bin を消す。
//
//   node tools/rashinban-sync.mjs status <一覧.json>
//     アーティファクトのファイル一覧（path と sha256 の配列。list_files の答えをそのまま保存したものでもよい）と、
//     サイトに入っている中身（復号して比べる）を比べ、取り込みが必要なファイルを出す。
//
// 鍵：環境変数 RASHINBAN_KEY_FILE のファイル（既定は隣のクローンの ../kyotsu-kakomon/.kakomon-key）。
// 鍵は共通テスト過去問演習と同じ（Firestore の catalog/kakomon）。鍵の中身は表示しない。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptFile, encryptFile, keyBytes } from './kke1.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'rashinban', 'index.html');
const ENC = join(ROOT, 'public', 'rashinban', 'enc');
const SAFE = /^data\/[A-Za-z0-9._/-]+$/;

const sha256 = (b) => createHash('sha256').update(b).digest('hex');

// サイトの色（勉強ホーム・和文英訳・共通テスト過去問演習と同じ、少しあたたかい白と黒）。
// アーティファクト版の色の変数を、ページの <style> の後ろで上書きする。科目ごとの色・ランプの色はそのまま。
// 目印の色（羅針盤の針・「分析（Claude）」の線）は、和文英訳の茶色にそろえる。
export const SITE_CSS = `<style id="site-colors">
:root{
  --bg:#F6F5F2; --surface:#FCFCFB; --paper:#FBFAF8; --ink:#1C1B19; --muted:#67645E; --line:#DFDDD8;
  --needle:#8A4B2A; --on-color:#FFFFFF;
}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){
    --bg:#121211; --surface:#1C1B19; --paper:#181715; --ink:#ECE9E3; --muted:#A29E96; --line:#35332F;
    --needle:#D79A72; --on-color:#121211;
  }
}
:root[data-theme="dark"]{
  --bg:#121211; --surface:#1C1B19; --paper:#181715; --ink:#ECE9E3; --muted:#A29E96; --line:#35332F;
  --needle:#D79A72; --on-color:#121211;
}
</style>`;

function loadKey() {
  const f = process.env.RASHINBAN_KEY_FILE || join(ROOT, '..', 'kyotsu-kakomon', '.kakomon-key');
  if (!existsSync(f)) throw new Error(`鍵のファイルがありません: ${f}（RASHINBAN_KEY_FILE で指定できます）`);
  return keyBytes(readFileSync(f, 'utf8'));
}

function walk(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, base, out);
    else out.push(relative(base, p).split(sep).join('/'));
  }
  return out;
}

/** アーティファクトの index.html → サイトのページ */
export function buildPage(src) {
  const text = src.toString('utf8');
  const sum = sha256(src);
  // 配信のときに前に付いた行（<!doctype html><html><head>…<body>）と、後ろの閉じタグを落とす
  const start = text.indexOf('<!DOCTYPE html>');
  if (start < 0) throw new Error('index.html に <!DOCTYPE html> がありません');
  const endM = /\n<\/html>/.exec(text.slice(start));
  if (!endM) throw new Error('index.html に </html> の行がありません');
  let html = text.slice(start, start + endM.index + endM[0].length) + '\n';

  const charset = '<meta charset="utf-8">';
  if (!html.includes(charset)) throw new Error(`index.html に ${charset} がありません`);
  const head = [
    charset,
    `<!-- 受験の羅針盤（アーティファクト版）の index.html（sha256 ${sum}）から tools/rashinban-sync.mjs が作ったページ。`,
    '     ここは直接直さず、アーティファクトを直してから写し直す（docs/RASHINBAN.md）。 -->',
    '<meta name="robots" content="noindex">',
    '<meta name="theme-color" content="#F6F5F2" media="(prefers-color-scheme: light)">',
    '<meta name="theme-color" content="#121211" media="(prefers-color-scheme: dark)">',
    '<script type="module" src="/src/rashinban/bridge.ts"></script>',
  ].join('\n');
  html = html.replace(charset, head);
  if (!html.includes('</head>')) throw new Error('index.html に </head> がありません');
  html = html.replace('</head>', SITE_CSS + '\n</head>');

  // 本体の <script>（<body> の中のただ1つ）は、鍵の用意ができてから bridge.ts が動かす
  const b = html.indexOf('<body>');
  const body = html.slice(b);
  const scripts = body.match(/<script\b[^>]*>/g) ?? [];
  if (scripts.length !== 1 || scripts[0] !== '<script>') {
    throw new Error(`<body> の中の <script> が想定と違います: ${scripts.join(' ')}`);
  }
  html = html.slice(0, b) + body.replace('<script>', '<script type="text/x-rashinban" id="rashinban-main">');
  return { html, sum };
}

function build(folder, prune) {
  const key = loadKey();
  const dir = resolve(folder);
  const idx = join(dir, 'index.html');
  if (existsSync(idx)) {
    const { html } = buildPage(readFileSync(idx));
    const old = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
    if (old !== html) {
      mkdirSync(dirname(PAGE), { recursive: true });
      writeFileSync(PAGE, html);
      console.log('rashinban/index.html を書きました');
    } else console.log('rashinban/index.html は変わりません');
  }
  const files = walk(join(dir, 'data')).map((p) => 'data/' + p);
  const bad = files.filter((p) => !SAFE.test(p) || p.includes('..'));
  if (bad.length) throw new Error('使えない名前のファイルがあります: ' + bad.join(', '));
  let wrote = 0;
  for (const rel of files) {
    const out = join(ENC, rel + '.bin');
    const enc = encryptFile(key, rel, readFileSync(join(dir, rel)));
    if (existsSync(out) && readFileSync(out).equals(enc)) continue;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, enc);
    wrote++;
  }
  const have = new Set(files);
  const stale = walk(ENC)
    .filter((p) => p.endsWith('.bin'))
    .map((p) => p.slice(0, -4))
    .filter((p) => !have.has(p));
  console.log(`データ ${files.length} 個（書き直したもの ${wrote} 個）`);
  if (stale.length) {
    if (prune) {
      for (const p of stale) rmSync(join(ENC, p + '.bin'));
      console.log(`フォルダにないデータ ${stale.length} 個を消しました`);
    } else console.log(`フォルダにないデータ ${stale.length} 個はそのまま（消すときは --prune）`);
  }
}

function status(listFile) {
  const key = loadKey();
  const raw = JSON.parse(readFileSync(listFile, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw.files;
  if (!Array.isArray(list)) throw new Error('一覧の形が違います（path と sha256 の配列）');
  const changed = [];
  const added = [];
  for (const f of list) {
    if (f.path === 'index.html') {
      const page = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
      if (!page.includes(`sha256 ${f.sha256}`)) changed.push(f.path);
      continue;
    }
    if (!SAFE.test(f.path)) continue;
    const p = join(ENC, f.path + '.bin');
    if (!existsSync(p)) {
      added.push(f.path);
      continue;
    }
    let sum = '';
    try {
      sum = sha256(decryptFile(key, readFileSync(p)));
    } catch {
      sum = '';
    }
    if (sum !== f.sha256) changed.push(f.path);
  }
  const listed = new Set(list.map((f) => f.path));
  const gone = walk(ENC)
    .filter((p) => p.endsWith('.bin'))
    .map((p) => p.slice(0, -4))
    .filter((p) => !listed.has(p));
  const show = (title, a) => {
    console.log(`${title}: ${a.length}`);
    for (const p of a) console.log('  ' + p);
  };
  show('変わったもの', changed);
  show('サイトにまだないもの', added);
  show('アーティファクトから消えたもの', gone);
}

// コマンドとして動かしたときだけ（テストから buildPage を読み込んだときは動かさない）
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (cmd === 'build' && arg) build(arg, rest.includes('--prune'));
  else if (cmd === 'status' && arg) status(arg);
  else {
    console.error('使い方: node tools/rashinban-sync.mjs build <フォルダ> [--prune] | status <一覧.json>');
    process.exit(1);
  }
}
