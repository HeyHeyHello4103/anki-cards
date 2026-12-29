import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 英語 復習カードの上のデッキの列：教材の種類ではなく向き（英→日・日→英）で分ける（本人の希望・2026-12-28。docs/WABUN.md）。
// 鉄壁の和英（子のデッキ）も1つのデッキとして、日→英の列に出す（2026-12-28。「種類」の行をなくした）
const page = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('ページの中に見つかりません: ' + re);
  return m[0];
};
type Deck = { key: string; kind: string; parent?: string; label?: string };
const { deckRows, LATE_DECKS } = new Function(
  pick(/const DECK_ROWS = [^\n]*/) + '\n' + pick(/const LATE_DECKS = [^\n]*/) + '\n' + pick(/function deckRows\(decks\)\{[\s\S]*?\n\}/) + '\nreturn { deckRows, LATE_DECKS };',
)() as { deckRows: (decks: Deck[]) => { label: string; items: (Deck | { late: string })[] }[]; LATE_DECKS: Record<string, [string, string]> };

const d = (key: string, kind: string): Deck => ({ key, kind });
const show = (decks: Deck[]) => deckRows(decks).map((r) => [r.label, r.items.map((x) => ('late' in x ? `(${x.late})` : x.key))]);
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

  it('あとから読み込むデッキは、読み込むまで同じ場所を空けておく', () => {
    expect(show(wabun)).toEqual([
      ['単語・和訳（英→日）', ['(tp)', '(v)']],
      ['英作文（日→英）', ['(tp/和英)', '(v_je)', 'tetsu', 'todai', 'block2a']],
    ]);
    // 空けておく場所の名前は、読み込んだあとの名前と同じ
    expect(LATE_DECKS.v).toEqual([/key: JUKU_EJ, name: "([^"]+)"/.exec(page)![1], 'juku']);
    expect(LATE_DECKS.v_je).toEqual([/key: JUKU_JE, name: "([^"]+)"/.exec(page)![1], 'juku']);
    expect(LATE_DECKS.tp).toEqual(['鉄壁 英和', 'tango']);
    expect(LATE_DECKS['tp/和英']).toEqual(['鉄壁 和英', 'tango']);
  });

  it('並びに書いていないデッキも、どちらかの列の後ろに出す（足したデッキが消えない）', () => {
    const rows = show([d('new1', 'wabun'), ...wabun, ...juku, d('new2', 'juku'), d('tp', 'tango'), tpje]);
    expect(rows[0][1]).toEqual(['tp', 'v', 'new2']);
    expect(rows[1][1]).toEqual(['tp_x', 'v_je', 'tetsu', 'todai', 'block2a', 'new1']);
  });
});
