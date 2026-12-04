// 自動マージしてよいかを決める（.github/workflows/automerge.yml から呼ぶ。docs/AUTOMERGE.md）。
// プルリクエストで変わったファイルの中に、手でマージするもの（.github/automerge-manual.txt）が1つでもあれば自動ではマージしない。
// workflow は pull_request_target で動くので、このファイルと一覧は main の版が使われる（プルリクエストの側で書き換えても効かない）。
//
//   node .github/automerge-check.mjs <ファイル一覧.jsonl> <変わったファイルの数>
//   一覧の1行は {"f": ファイル名, "p": 名前を変える前の名前（なければ null）}
//   終わりのコード 0 = 自動でマージしてよい / 3 = 手でマージする / それ以外 = 判定できなかった
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 一覧の1行（# から後ろはコメント）をパスの形にする。/ で終わるものはその中すべて、* は / を含まない任意の文字列 */
export function patternOf(line) {
  const p = line.replace(/#.*$/, '').trim();
  if (!p) return null;
  const body = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp('^' + body + (p.endsWith('/') ? '' : '$'));
}

export function manualFiles(files, listText) {
  const pats = listText.split('\n').map(patternOf).filter(Boolean);
  return [...new Set(files)].filter((f) => pats.some((re) => re.test(f)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [listFile, countArg] = process.argv.slice(2);
  const rows = readFileSync(listFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const names = rows.map((r) => r.f);
  const files = [...names, ...rows.map((r) => r.p).filter(Boolean)];
  const count = Number(countArg);
  if (!Number.isInteger(count) || count !== new Set(names).size) {
    console.log(`変わったファイルの一覧を全部は取れませんでした（${new Set(names).size} / ${countArg}）。手でマージしてください。`);
    process.exit(3);
  }
  const hit = manualFiles(files, readFileSync(new URL('./automerge-manual.txt', import.meta.url), 'utf8'));
  if (hit.length) {
    console.log('手でマージするファイルが入っているので、自動ではマージしません：');
    for (const f of hit) console.log('- `' + f + '`');
    process.exit(3);
  }
  console.log(`変わったファイル ${count} 個は、どれも自動でマージしてよいものです。`);
}
