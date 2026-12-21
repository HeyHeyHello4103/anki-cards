import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 鉄壁の区分：10セクションずつの5区分（#1〜#10・#11〜#20・#21〜#30・#31〜#40・#41〜#50。2026-12-21。docs/WABUN.md）。
// 前の5セクションずつの名前は s5 に残し、3回目以降のそろえ（TANGO_BATCHES）はそれで選ぶ。
const src = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const a = src.indexOf('const td = await r.json();');
const b = src.indexOf('if (applyTangoSolid() | applySpreadFix()');
if (a < 0 || b < 0 || b < a) throw new Error('鉄壁の読み込み部分が見つからない');
const LOADER = src.slice(a, b).replace(/\}\s*$/, '');

type Card = { id: string; sec?: string; s5?: string; h?: string; m?: string };
type Deck = { key: string; name?: string; parent?: string; label?: string; kind?: string; cards: Card[] };
async function load(tp: Deck[], s1: Record<string, unknown>) {
  const DECKS: Deck[] = [];
  const deckOf = (k: string) => DECKS.find((d) => d.key === k);
  const r = { json: async () => tp };
  const fetch = async () => ({ ok: true, json: async () => s1 });
  const fn = new Function('r', 'fetch', 'DECKS', 'deckOf', 'TANGO_X_URL', 'return (async () => { ' + LOADER + ' })();');
  await fn(r, fetch, DECKS, deckOf, 'x');
  return DECKS;
}
const card = (n: number): Card => ({ id: 'tp-' + String(n).padStart(4, '0'), h: 'w' + n, m: 'm' + n });

describe('鉄壁の区分（10セクションずつ）', () => {
  it('英和：本のセクションから #1〜#10 などの区分にし、前の5セクションずつの名前を s5 に残す', async () => {
    const tp: Deck[] = [{ key: 'tp', name: '鉄壁', cards: [card(1), card(600), card(726), card(1530), card(1800)] }];
    const s1 = {
      add: [
        { after: 'tp-0600', id: 'tp-0600a', h: 'a', m: 'a' },                     // 区分の指定なし：前のカードと同じ
        { after: 'tp-1530', id: 'tp-1530a', h: 'b', m: 'b', sec: '#46〜#50' },   // 前の5セクションずつの名前で指定
      ],
    };
    const [d] = await load(tp, s1);
    const got = Object.fromEntries(d.cards.map((c) => [c.id, [c.sec, c.s5]]));
    expect(got).toEqual({
      'tp-0001': ['#1〜#10', '#1〜#5'],
      'tp-0600': ['#1〜#10', '#6〜#10'],
      'tp-0600a': ['#1〜#10', '#6〜#10'],
      'tp-0726': ['#11〜#20', '#11〜#15'],
      'tp-1530': ['#31〜#40', '#36〜#40'],
      'tp-1530a': ['#41〜#50', '#46〜#50'],
      'tp-1800': ['#41〜#50', '#41〜#45'],
    });
    expect(new Set(d.cards.map((c) => c.sec)).size).toBe(4);
  });

  it('和英：セクション番号から英和と同じ区分にする', async () => {
    const tp: Deck[] = [{ key: 'tp', name: '鉄壁', cards: [card(1)] }];
    const s1 = { decks: [{ key: 'tpx', parent: 'tp', label: '和英', cards: [{ id: 'x1', sec: '#12 多義語・1' }, { id: 'x2', sec: '#50 難単語・4' }, { id: 'x3', sec: '#10 場所・領域・範囲' }] }] };
    const decks = await load(tp, s1);
    const x = decks.find((d) => d.key === 'tpx')!;
    expect(x.cards.map((c) => [c.sec, c.s5])).toEqual([['#11〜#20', '#11〜#15'], ['#41〜#50', '#46〜#50'], ['#1〜#10', '#6〜#10']]);
  });

  it('そろえ（TANGO_BATCHES）は前の5セクションずつの名前（s5）で選ぶ', () => {
    expect(src).toContain('typeof from === "string" ? (c.s5 || c.sec) !== from');
  });
});
