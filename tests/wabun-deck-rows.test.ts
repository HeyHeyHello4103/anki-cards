// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { closeCards } from './cards/harness';
import { runPage } from './cards/page';

// 英語 復習カードの上のデッキの列：教材の種類ではなく向き（英→日・日→英）で分ける（本人の希望・2026-12-28。docs/WABUN.md）。
// 鉄壁の和英（子のデッキ）も1つのデッキとして、日→英の列に出す（2026-12-28。「種類」の行をなくした）
type Deck = { key: string; kind: string; name?: string; parent?: string; label?: string };
type Waiting = { wait: string; bad: boolean };
type Fns = { rows: () => { label: string; items: (Deck | Waiting)[]; note: string }[]; DECKS: Deck[]; loaded: Record<string, string>; LATE_DECKS: Record<string, [string, string]> };
const page = await runPage<Fns>('wabun', { names: ['rows', 'DECKS', 'loaded', 'LATE_DECKS'] });
const { rows, DECKS, loaded, LATE_DECKS } = page.fns;
const names = Object.fromEntries(DECKS.map((x) => [x.key, x.name]));   // 読み込んだあとの名前
afterAll(closeCards);

const d = (key: string, kind: string): Deck => ({ key, kind });
/** デッキを decks にしたときの列。読み込みを待っているボタンは（名前）、読み込めなかったら（名前！） */
const show = (decks: Deck[], state = 'ok') => {
  DECKS.splice(0, DECKS.length, ...decks);
  Object.assign(loaded, { tango: state, juku: state });
  return rows().map((r) => [r.label, r.items.map((x) => ('wait' in x ? `(${x.wait}${x.bad ? '！' : ''})` : x.key))]);
};
const wabun = [d('tetsu', 'wabun'), d('todai', 'wabun'), d('block2a', 'wabun')];
const juku = [d('v', 'juku'), d('v_je', 'juku')];
// 鉄壁の和英のキーはデータで決まるので、親のキーと種類の名前（tp/和英）で並べる
const tpje: Deck = { key: 'tp_x', kind: 'tango', parent: 'tp', label: '和英' };

describe('英語 復習カードのデッキの列', () => {
  it('英→日 と 日→英 の2列に分け、短いものから順に並べる（読み込んだ順によらない）', () => {
    const want = [
      ['単語・和訳（英→日）', ['tp', 'v']],
      ['英作文（日→英）', ['tp_x', 'v_je', 'tetsu', 'todai', 'block2a']],
    ];
    expect(show([...wabun, ...juku, d('tp', 'tango'), tpje])).toEqual(want);
    expect(show([tpje, ...wabun, d('tp', 'tango'), ...juku].reverse())).toEqual(want);
  });

  it('あとから読み込むデッキは、読み込むまで同じ場所を空けておく。読み込めなければ知らせる', () => {
    const want = (mark: string) => [
      ['単語・和訳（英→日）', ['鉄壁 英和', '和訳表現'].map((x) => `(${x}${mark})`)],
      ['英作文（日→英）', [...['鉄壁 和英', '英訳表現'].map((x) => `(${x}${mark})`), 'tetsu', 'todai', 'block2a']],
    ];
    expect(show(wabun, 'loading')).toEqual(want(''));
    expect(rows().map((r) => r.note)).toEqual(['', '']);
    expect(show(wabun, 'error')).toEqual(want('！'));
    for (const r of rows()) expect(r.note).toBe('読み込めなかったカードがあります。ページを開き直してください。');
    expect(show(wabun)[0][1]).toEqual([]);   // 読み込めたのにないデッキの場所は空けない
    // 空けておく場所の名前は、読み込んだあとの名前と同じ
    expect([LATE_DECKS.v, LATE_DECKS.v_je]).toEqual([[names.v, 'juku'], [names.v_je, 'juku']]);
    expect(LATE_DECKS.tp).toEqual(['鉄壁 英和', 'tango']);
    expect(LATE_DECKS['tp/和英']).toEqual(['鉄壁 和英', 'tango']);
  });

  it('並びに書いていないデッキも、どちらかの列の後ろに出す（足したデッキが消えない）', () => {
    const rows = show([d('new1', 'wabun'), ...wabun, ...juku, d('new2', 'juku'), d('tp', 'tango'), tpje]);
    expect(rows[0][1]).toEqual(['tp', 'v', 'new2']);
    expect(rows[1][1]).toEqual(['tp_x', 'v_je', 'tetsu', 'todai', 'block2a', 'new1']);
  });
});
