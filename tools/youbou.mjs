#!/usr/bin/env node
// 届いた要望のうち、まだ持ち主に確かめていないもの（docs/YOUBOU.md の「確認の記録」にない id）を出す。毎朝 AI が使う。
//
//   curl -s "https://firestore.googleapis.com/v1/projects/anki-cards-81b14/databases/(default)/documents/youbou?pageSize=300&key=…" -o /tmp/youbou.json
//   node tools/youbou.mjs /tmp/youbou.json
//
// 届いた要望は自動では直さない。1件ずつ持ち主に「対応する／対応しない」を確かめてから（docs/YOUBOU.md）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatYoubou, fromRest, logIds, pendingYoubou } from './youbou-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2];
if (!file) {
  console.error('使い方：node tools/youbou.mjs /tmp/youbou.json');
  process.exit(2);
}
const json = JSON.parse(fs.readFileSync(file, 'utf8'));
if (json.error) {
  // 403 はルールがまだ Firebase に貼られていないとき（docs/YOUBOU.md「置き場」）
  console.error(`要望を読めませんでした（${json.error.code} ${json.error.status}）`);
  process.exit(1);
}
if (json.nextPageToken) console.error('300件を超えています。pageToken で続きも読んでください。');
const items = fromRest(json);
const todo = pendingYoubou(items, logIds(fs.readFileSync(path.join(ROOT, 'docs', 'YOUBOU.md'), 'utf8')));
process.stdout.write(formatYoubou(todo) + '\n');
console.error(`要望 ${items.length}件のうち、まだ確かめていないもの ${todo.length}件`);
