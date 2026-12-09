#!/usr/bin/env node
// まちがいカードの下書きを作る（毎朝 AI が使う。docs/MACHIGAI.md）。
//
//   node tools/machigai.mjs pending /tmp/mc/req.json > /tmp/mc/todo.json
//       依頼の一覧（docs/MACHIGAI.md の curl で取ったもの）から、まだ下書きがないものに
//       共通テスト過去問演習の判断の根拠（g：根拠すべて、p：要点）を付けて出す
//   node tools/machigai.mjs pack /tmp/mc/new.json
//       作った下書き（{依頼のid: {at, cards:[{q,a,n?}], chk, p?, why?}}）を確かめ、
//       public/machigai/drafts.json.bin に足して暗号化し直す（機械で分かる誤りがあれば止まる）
//   node tools/machigai.mjs show
//       今の下書きをすべて出す
//
// 鍵：環境変数 KAKOMON_KEY、なければ RASHINBAN_KEY_FILE のファイル（既定は隣のクローンの ../kyotsu-kakomon/.kakomon-key）。
// 判断の根拠は隣のクローンの ../kyotsu-kakomon/public/enc/data/kk/<回>.json.bin（環境変数 KAKOMON_DIR で変えられる）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptFile, encryptFile, keyBytes } from './kke1.mjs';
import { eidOf, fromRest, lintDraft, mergeDrafts, pending } from './machigai-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KK = process.env.KAKOMON_DIR || path.join(ROOT, '..', 'kyotsu-kakomon');
const BIN = path.join(ROOT, 'public', 'machigai', 'drafts.json.bin');
const REL = 'machigai/drafts.json';

function key() {
  if (process.env.KAKOMON_KEY) return keyBytes(process.env.KAKOMON_KEY);
  const f = process.env.RASHINBAN_KEY_FILE || path.join(KK, '.kakomon-key');
  if (!fs.existsSync(f)) throw new Error('鍵がありません（KAKOMON_KEY か ' + f + '）');
  return keyBytes(fs.readFileSync(f, 'utf8'));
}

function readDrafts(k) {
  if (!fs.existsSync(BIN)) return { v: 1, at: '', drafts: {} };
  return JSON.parse(decryptFile(k, fs.readFileSync(BIN)).toString('utf8'));
}

const kkCache = {};
function kkOf(k, qid) {
  const eid = eidOf(qid);
  if (!(eid in kkCache)) {
    const f = path.join(KK, 'public', 'enc', 'data', 'kk', eid + '.json.bin');
    kkCache[eid] = fs.existsSync(f) ? JSON.parse(decryptFile(k, fs.readFileSync(f)).toString('utf8')) : {};
  }
  return kkCache[eid][qid] || null;
}

const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 日本時間の日付

const [cmd, file] = process.argv.slice(2);
const k = key();
if (cmd === 'pending') {
  const reqs = fromRest(JSON.parse(fs.readFileSync(file, 'utf8')));
  const todo = pending(reqs, readDrafts(k)).map((r) => {
    const kk = kkOf(k, r.qid);
    return { ...r, kk: kk ? { target: kk.g?.[r.g] ?? null, g: kk.g, p: kk.p ?? null } : null };
  });
  process.stdout.write(JSON.stringify(todo, null, 1) + '\n');
  console.error(`依頼 ${reqs.length}件のうち、下書きがないもの ${todo.length}件`);
} else if (cmd === 'pack') {
  const add = JSON.parse(fs.readFileSync(file, 'utf8'));
  const errs = Object.entries(add).flatMap(([id, d]) => lintDraft(id, d));
  if (errs.length) {
    console.error('下書きに直すところがあります（直してからもう一度）：\n' + errs.map((e) => '  - ' + e).join('\n'));
    process.exit(1);
  }
  const out = mergeDrafts(readDrafts(k), add, today());
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  fs.writeFileSync(BIN, encryptFile(k, REL, Buffer.from(JSON.stringify(out))));
  console.error(`下書き ${Object.keys(add).length}件を足しました（全部で ${Object.keys(out.drafts).length}件）`);
} else if (cmd === 'show') {
  process.stdout.write(JSON.stringify(readDrafts(k), null, 1) + '\n');
} else {
  console.error('使い方：node tools/machigai.mjs pending <依頼の一覧.json> | pack <下書き.json> | show');
  process.exit(1);
}
