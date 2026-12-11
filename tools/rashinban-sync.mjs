#!/usr/bin/env node
// 受験の羅針盤（rashinban/）のデータの道具。docs/RASHINBAN.md を参照。
// 2026-12-06 からはサイトが本体（アーティファクトは更新を終えた）。データはサイトで直す：export で取り出し、直して、build で暗号化する。
//
//   node tools/rashinban-sync.mjs export <フォルダ>
//     public/rashinban/enc/data/**.bin を復号して <フォルダ>/data/** に書く（平文。リポジトリに入れない）。
//
//   node tools/rashinban-sync.mjs build <フォルダ> [--prune] [--page]
//     <フォルダ>/data/** を暗号化して public/rashinban/enc/data/**.bin に書く（中身が同じファイルは同じ結果になるので、変わった分だけが差分に出る）。
//     --prune を付けると、フォルダにないデータの .bin を消す（フォルダがデータ全部のときだけ）。
//     --page を付けたときだけ、<フォルダ>/index.html（アーティファクト版）から rashinban/index.html を作り直す（ふだんはページを直接直す）。
//
//   node tools/rashinban-sync.mjs sets
//     過去問セット（#/sets。docs/KAKOSET.md）の一覧と類題（public/kakoset/sets.json.bin）を、サイトの羅針盤のデータから作り直す。
//     build の最後にも自動で動く。題名から大学・年度・大問を読めない問題があれば止まる（新しい大学を足したときの形の確かめ）。
//
//   node tools/rashinban-sync.mjs status <一覧.json>（アーティファクトから写していたときのもの）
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
import { buildSim, isTarget, parseEntry, questionsOf, simText } from './kakoset-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'rashinban', 'index.html');
const ENC = join(ROOT, 'public', 'rashinban', 'enc');
const SAFE = /^data\/[A-Za-z0-9._/-]+$/;
// 過去問セットの一覧と類題（羅針盤のデータから作る。enc/ の外に置くので、build --prune で消えない）
const SETS = join(ROOT, 'public', 'kakoset', 'sets.json.bin');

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

// 表示の明るさ（勉強ホーム・共通テスト過去問演習と共通の設定 kk:theme）を、ページを開いた直後に当てる
const THEME_SCRIPT = `<script>
// 表示の明るさ（勉強ホーム・共通テスト過去問演習と共通。localStorage の kk:theme、はじめはライト。src/lib/theme.ts）
(function () {
  function apply() {
    var t = 'light';
    try { t = localStorage.getItem('kk:theme') || 'light'; } catch (_) {}
    var r = document.documentElement, dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    if (t === 'light' || t === 'dark') r.setAttribute('data-theme', t); else r.removeAttribute('data-theme');
    var ms = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < ms.length; i++) ms[i].content = (t === 'dark' || (t === 'auto' && dark)) ? '#121211' : '#F6F5F2';
  }
  apply();
  window.addEventListener('storage', function (e) { if (e.key === 'kk:theme' || e.key === null) apply(); });
  if (window.matchMedia) { var q = matchMedia('(prefers-color-scheme: dark)'); if (q.addEventListener) q.addEventListener('change', apply); }
})();
</script>`;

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
    THEME_SCRIPT,
    '<link rel="icon" href="../rashinban-icon.svg" type="image/svg+xml">',
    '<link rel="apple-touch-icon" href="../rashinban-apple-touch-icon.png">',
    '<script type="module" src="/src/rashinban/bridge.ts"></script>',
    '<script type="module" src="/src/lib/pageNameApply.ts"></script>',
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

function build(folder, prune, page) {
  const key = loadKey();
  const dir = resolve(folder);
  const idx = join(dir, 'index.html');
  if (existsSync(idx) && !page) console.log('index.html はそのまま（ページはサイトで直接直す。アーティファクト版から作り直すときは --page）');
  if (existsSync(idx) && page) {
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
  sets(key);
}

/** 今のデータを平文で取り出す（直すため。取り出したフォルダはリポジトリに入れない） */
function exportData(folder) {
  const key = loadKey();
  const dir = resolve(folder);
  let n = 0;
  for (const p of walk(ENC).filter((x) => x.endsWith('.bin'))) {
    const rel = p.slice(0, -4);
    if (!SAFE.test(rel)) continue;
    const out = join(dir, rel);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, decryptFile(key, readFileSync(join(ENC, p))));
    n++;
  }
  console.log(`${n} 個を ${dir}/data に取り出しました（平文。リポジトリに入れず、終わったら消す）`);
}

/** 過去問セットの一覧と類題を作り直す（docs/KAKOSET.md）。読めない題名があれば Error */
function sets(key = loadKey()) {
  const read = (rel) => JSON.parse(decryptFile(key, readFileSync(join(ENC, rel + '.bin'))).toString('utf8'));
  const index = read('data/index.json');
  const bundles = new Map();
  const entryOf = (it) => {
    if (it.bundle) {
      if (!bundles.has(it.bundle)) bundles.set(it.bundle, read(it.bundle));
      return bundles.get(it.bundle).items?.[it.id];
    }
    return read(`data/items/${it.id}.json`);
  };
  const errors = [];
  const docs = [];
  for (const it of index.items) {
    if (!isTarget(it)) continue;
    let e;
    try {
      e = parseEntry(it);
    } catch (err) {
      errors.push(err.message);
      continue;
    }
    const full = entryOf(it);
    if (!full) {
      errors.push(`中身が見つかりません: ${it.id}`);
      continue;
    }
    const secs = Array.isArray(full.sections) ? full.sections : [];
    const an = secs.some((x) => /分析/.test(String(x.label || '')));
    docs.push({ e, an, it, q: questionsOf(secs), text: simText(e, it.keywords, secs) });
  }
  if (errors.length) throw new Error('過去問セットの一覧を作れません（題名の形を確かめてください）:\n  ' + errors.join('\n  '));
  const ids = new Set();
  for (const d of docs) {
    if (ids.has(d.e.id)) throw new Error(`同じ id が2つあります: ${d.e.id}`);
    ids.add(d.e.id);
  }
  const items = docs.map(({ e, an, it, q }) => ({
    ...e,
    an,
    sol: it.hasAnswer === true,
    b: it.bundle || null,
    ...(q.length ? { q } : {}),
    ...(Array.isArray(it.keywords) && it.keywords.length ? { kw: it.keywords } : {}),
  }));
  const out = { v: 1, updated: index.updated || '', items, sim: buildSim(docs) };
  const enc = encryptFile(key, 'kakoset/sets.json', Buffer.from(JSON.stringify(out)));
  if (existsSync(SETS) && readFileSync(SETS).equals(enc)) {
    console.log(`過去問セットの一覧は変わりません（${items.length} 題）`);
    return;
  }
  mkdirSync(dirname(SETS), { recursive: true });
  writeFileSync(SETS, enc);
  console.log(`過去問セットの一覧を書きました（${items.length} 題、類題つき ${Object.keys(out.sim).length} 題）`);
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
  if (cmd === 'build' && arg) build(arg, rest.includes('--prune'), rest.includes('--page'));
  else if (cmd === 'export' && arg) exportData(arg);
  else if (cmd === 'status' && arg) status(arg);
  else if (cmd === 'sets') sets();
  else {
    console.error('使い方: node tools/rashinban-sync.mjs export <フォルダ> | build <フォルダ> [--prune] [--page] | sets | status <一覧.json>');
    process.exit(1);
  }
}
