import type { DayList } from './logic';

/**
 * 朝の案を選び直すとき（docs/TODAY.md）。gone は、前に○にして今度は×にした案の行のキー（項目の id か、暗記カードの行のキー）。
 * その項目を外し、順番は付け直すので全部いったん外す（残しておくと、前の番号と重なって「1・1・2」になる。2026-12-29 の点検の B2）。
 * 自分で書いた項目を済みにしていたら、やった記録なので外さない
 */
export function beforeDecide(list: DayList, gone: string[]): DayList {
  const items = list.items.filter((e) => !gone.includes(e.id) || (e.k === 'free' && e.done));
  const left = new Set(items.map((e) => e.id));
  const meta: DayList['meta'] = {};
  for (const [k, v] of Object.entries(list.meta)) if (v.m && (left.has(k) || !gone.includes(k))) meta[k] = { m: v.m };
  return { ...list, items, show: list.show.filter((k) => !gone.includes(k)), meta };
}
