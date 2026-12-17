/**
 * サイトへの要望（docs/YOUBOU.md）。勉強ホームのいちばん下の「要望を送る」から送る。
 * 送った要望は Firestore の youbou/{自動のid} に入る（名前・メール・uid は入れない）。
 * 届いた要望は自動では直さない。毎朝 AI が読み、持ち主に1件ずつ「対応する／しない」を確かめてから対応する（本人の希望・2026-12-10）。
 * ここは画面や Firebase を使わない部分（tests/youbou.test.ts で確かめる）。
 * 置き場の名前・項目・種類は firestore.rules の match /youbou/{id} と tools/youbou-lib.mjs と同じ。変えるときは3つともそろえる。
 */
export const YOUBOU_COL = 'youbou';
export const YOUBOU_MAX = 1000;
/** ページの名前の長さの上限（firestore.rules と同じ） */
export const PAGE_MAX = 40;
/** どのページか決めないとき */
export const PAGE_ANY = '全体・決めない';

/** 要望の種類（id は保存する値） */
export const YOUBOU_KINDS = [
  ['feature', 'ほしい機能'],
  ['fix', '動かない・おかしい'],
  ['look', '見た目・使いやすさ'],
  ['other', 'その他'],
] as const;
export type YoubouKind = (typeof YOUBOU_KINDS)[number][0];
const KIND_IDS: readonly string[] = YOUBOU_KINDS.map(([k]) => k);

/** 送る中身（at はサーバーの時刻を送るときに足す） */
export type Youbou = { kind: YoubouKind; page: string; text: string; st: 'new' };

/**
 * フォームの値から送る中身を作る。pages は選べるページの名前（PAGE_ANY を含む）。
 * 足りない・長すぎるときは Error（画面にそのまま出す文）
 */
export function makeYoubou(f: { kind: string; page: string; text: string }, pages: readonly string[]): Youbou {
  const text = String(f.text ?? '').trim();
  if (!text) throw new Error('要望の中身を書いてください。');
  if (text.length > YOUBOU_MAX) throw new Error(`${YOUBOU_MAX}字までにしてください（今 ${text.length}字）。`);
  if (!KIND_IDS.includes(f.kind)) throw new Error('「種類」を選んでください。');
  if (!pages.includes(f.page) || f.page.length > PAGE_MAX) throw new Error('「どのページ」を選び直してください。');
  return { kind: f.kind as YoubouKind, page: f.page, text, st: 'new' };
}

/**
 * 暗記カードのページの「このカードは変」から、勉強ホームの「要望を送る」を書きかけで開く（2026-12-17 見た目の統一。まちがいカードと同じ言葉）。
 * カードのページが sessionStorage の PREFILL_KEY に { kind, page, text } を入れて勉強ホームへ移り、勉強ホームが読んだらすぐ消す。
 * 送るのは本人が「送る」を押したときだけ（ここでは送らない）。
 */
export const PREFILL_KEY = 'youbou-prefill';
export type YoubouPrefill = { kind: YoubouKind; page: string; text: string };

/** 書きかけの中身を読む。種類が分からなければ「動かない・おかしい」、選べないページなら「全体・決めない」にして文の頭にページ名を書く */
export function readPrefill(raw: string | null, pages: readonly string[]): YoubouPrefill | null {
  if (!raw) return null;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const page0 = typeof r.page === 'string' ? r.page : '';
  const text0 = typeof r.text === 'string' ? r.text : '';
  const kind = (typeof r.kind === 'string' && KIND_IDS.includes(r.kind) ? r.kind : 'fix') as YoubouKind;
  const known = pages.includes(page0) && page0.length <= PAGE_MAX;
  const text = (known || !page0 ? text0 : `（${page0}）\n` + text0).slice(0, YOUBOU_MAX);
  if (!text.trim()) return null;
  return { kind, page: known ? page0 : PAGE_ANY, text };
}
