// サイトへの要望（docs/YOUBOU.md）を毎朝読むときの、画面や Firebase を使わない部分。tests/youbou.test.ts で確かめる。
// 種類の id と名前は src/lib/youbou.ts・firestore.rules と同じ（テストで食い違わないか確かめる）。
import { fromRest } from './machigai-lib.mjs';

export { fromRest };

/** 要望の種類（id → 名前） */
export const KINDS = {
  feature: 'ほしい機能',
  fix: '動かない・おかしい',
  look: '見た目・使いやすさ',
  other: 'その他',
};

/** docs/YOUBOU.md の「確認の記録」の表から id を取り出す（持ち主に確かめて、決まったもの） */
export function logIds(md) {
  const log = String(md).split('## 確認の記録')[1] || '';
  return log
    .split('\n')
    .map((l) => l.split('|').map((c) => c.trim()))
    .filter((c) => c.length > 3 && /^[A-Za-z0-9]{10,40}$/.test(c[2]))
    .map((c) => c[2]);
}

/** まだ持ち主に確かめていない要望（記録になく、済みにもなっていないもの）。古い順 */
export function pendingYoubou(items, ids) {
  const done = new Set(ids);
  return items.filter((r) => !done.has(r.id) && r.st !== 'done');
}

/** サーバーの時刻（ISO）を日本時間の「YYYY-MM-DD HH:MM」に */
export function jst(at) {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return '';
  return new Date(t + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
}

/** AI が読む一覧（1件ずつ持ち主に確かめるときの材料） */
export function formatYoubou(list) {
  if (!list.length) return 'まだ確かめていない要望はありません。';
  const lines = [`まだ確かめていない要望 ${list.length}件（docs/YOUBOU.md の手順で、1件ずつ持ち主に確かめてください。直すのは決まってから）`, ''];
  for (const r of list) {
    lines.push(`- [${r.id}] ${jst(r.at)}（日本時間）／${KINDS[r.kind] || r.kind}／${r.page || '—'}`);
    for (const t of String(r.text ?? '').split('\n')) lines.push(`    ${t}`);
  }
  return lines.join('\n');
}
