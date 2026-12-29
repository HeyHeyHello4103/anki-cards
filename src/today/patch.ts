import type { DayList, Entry, OfferState, RowMeta, SnapRow } from './logic';

/**
 * 「今日やること」の変えた所だけの形（docs/TODAY.md）。
 * 前はその日の文書を丸ごと上書きしていたので、まだ読めていない端末や表示の古い端末で触ると、ほかの端末で入れた分が消えた
 * （2026-12-29 の点検の A3・A4）。ここで変えた所を取り出し、保存するときにアカウントの今の中身に足す（src/today/dayBox.ts）。
 * 同じものを2回足しても、結果は変わらない（送り直しても二重にならない）。
 */
export type DayPatch = {
  /** 足した項目・外した項目（id）・中身を変えた項目 */
  add?: Entry[];
  drop?: string[];
  edit?: Entry[];
  hide?: Flips;
  show?: Flips;
  /** 目安と順番（null は消した） */
  meta?: Record<string, RowMeta | null>;
  off?: OfferState;
  snap?: SnapRow[];
};
type Flips = { on?: string[]; off?: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function flips(a: string[], b: string[]): Flips | undefined {
  const on = b.filter((x) => !a.includes(x));
  const off = a.filter((x) => !b.includes(x));
  return on.length || off.length ? { ...(on.length ? { on } : {}), ...(off.length ? { off } : {}) } : undefined;
}
const flip = (a: string[], f: Flips | undefined) => (f ? [...a.filter((x) => !f.off?.includes(x)), ...(f.on ?? []).filter((x) => !a.includes(x))] : a);

/** a から b への変えた所。変わっていなければ null */
export function diffDay(a: DayList, b: DayList): DayPatch | null {
  const p: DayPatch = {};
  const had = new Map(a.items.map((e) => [e.id, e]));
  const has = new Set(b.items.map((e) => e.id));
  const add = b.items.filter((e) => !had.has(e.id));
  const drop = a.items.filter((e) => !has.has(e.id)).map((e) => e.id);
  const edit = b.items.filter((e) => had.has(e.id) && !same(had.get(e.id), e));
  if (add.length) p.add = add;
  if (drop.length) p.drop = drop;
  if (edit.length) p.edit = edit;
  const hide = flips(a.hide, b.hide);
  const show = flips(a.show, b.show);
  if (hide) p.hide = hide;
  if (show) p.show = show;
  const meta: Record<string, RowMeta | null> = {};
  for (const k of new Set([...Object.keys(a.meta), ...Object.keys(b.meta)])) if (!same(a.meta[k], b.meta[k])) meta[k] = b.meta[k] ?? null;
  if (Object.keys(meta).length) p.meta = meta;
  if (!same(a.off, b.off)) p.off = b.off;
  if (!same(a.snap, b.snap)) p.snap = b.snap;
  return Object.keys(p).length ? p : null;
}

/** 変えた所を足す。ほかの端末で外した項目を変えていたときは、外したまま */
export function applyPatch(d: DayList, p: DayPatch): DayList {
  const have = new Set(d.items.map((e) => e.id));
  const edit = new Map((p.edit ?? []).map((e) => [e.id, e]));
  const items = [...d.items.filter((e) => !p.drop?.includes(e.id)).map((e) => edit.get(e.id) ?? e), ...(p.add ?? []).filter((e) => !have.has(e.id))];
  const meta = { ...d.meta };
  for (const [k, v] of Object.entries(p.meta ?? {})) {
    if (v) meta[k] = v;
    else delete meta[k];
  }
  return { ...d, items, hide: flip(d.hide, p.hide), show: flip(d.show, p.show), meta, off: p.off ?? d.off, snap: p.snap ?? d.snap };
}
