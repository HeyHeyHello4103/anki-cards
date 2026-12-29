// 管理の「記録のバックアップ」のファイル（docs/BACKUP.md）から、1人分の単語帳の記録を、各ページの「記録を取り込む」で戻せる形にして取り出す。
//   node tools/backup-pick.mjs kiroku-backup-20261229-2305.json            … 入っている人の一覧（名前・件数）
//   node tools/backup-pick.mjs kiroku-backup-20261229-2305.json <uid> <出力先フォルダ>
// 取り込みは、カードごとに最後に評価した時刻の新しいほうを残すので、あとから進めた分は消えない。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'];

/** 1人分（ファイルの users[uid]）→ ページごとの控え（{app, v, exported, cards}） */
export function pickPages(person, at) {
  const out = {};
  for (const p of PAGES) {
    const cards = Object.assign({}, ...Object.values(person.subs[p] ?? {}).map((d) => d.cards ?? {}));
    if (Object.keys(cards).length) out[p] = { app: p + '-cards', v: 1, exported: at, cards };
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, uid, dir] = process.argv.slice(2);
  const o = JSON.parse(readFileSync(file, 'utf8'));
  if (o.app !== 'benkyo-home-backup') throw new Error('記録のバックアップのファイルではありません');
  const count = (c) => Object.entries(pickPages(c, o.at)).map(([p, x]) => `${p} ${Object.keys(x.cards).length}件`).join('・') || '単語帳の記録なし';
  if (!uid) for (const [id, c] of Object.entries(o.users)) console.log(id, c.name || '（名前なし）', count(c));
  else {
    mkdirSync(dir, { recursive: true });
    for (const [p, x] of Object.entries(pickPages(o.users[uid], o.at))) writeFileSync(join(dir, p + '-cards.json'), JSON.stringify(x));
    console.log(count(o.users[uid]));
  }
}
