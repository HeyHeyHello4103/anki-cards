import { vi } from 'vitest';
import type { Card, Rec } from '../../src/cards/types';
import { DAY, at, connectTo, dom, loadCards, openHtml, scriptOf, wait, type Cards, type FakeAccount, type PageName } from './harness';

/** 単語帳の4ページの本体（index.html の <script id="app">）を、作りもののカードで動かす道具 */

const c = (id: string, more: Partial<Card> = {}): Card => ({ id, q: id + 'の問題', a: id + 'の答え', ...more });
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** 見本のカード（本の中身ではない作りもの）。どのページも、意味が2つ以上のカードと1つのカードがある */
export const SAMPLE = {
  chiri: {
    data: { decks: [
      { key: 'print', name: '地理プリント 一問一答', group: '地理プリント', cards: range(12, (i) => c('chiri-01-' + String(i + 1).padStart(2, '0'), { sheet: 'プリント1', sec: '第' + (1 + (i % 2)) + '章', ...(i === 1 ? { ss: ['あ', 'い'] } : {}) })) },
      { key: 'map', name: '地図から答える', parent: 'print', cards: [c('chiri-map-x', { sheet: '地図' })] },
      { key: 'koku', name: '国の特徴', group: '国', cards: [c('koku-1', { sheet: '国' }), c('koku-2', { sheet: '国' })] },
    ] },
    maps: { regions: {}, items: {} },
  },
  ichimon: { data: { decks: [{ key: 'bio', name: '生物', group: '理科', skips: [{ sec: '遺伝', ex: '2026 本試', qn: '第1問', why: '読み取り', src: '根拠' }], cards: range(12, (i) => c('b' + i, { sec: '遺伝', ex: '2026 本試', qn: '第1問', sheet: '2026 本試 第1問', ...(i === 1 ? { ss: ['あ', 'い'] } : {}) })) }] } },
  kobun330: {
    // 本の文字起こしと同じ形（n 番号・c 章・w 見出し語・p 品詞・k 漢字・m 意味・e 例文・r 関連語・x 関連語の例文）
    words: range(12, (i) => ({ n: i + 1, c: 1 + (i % 5), w: 'ことば' + (i + 1), p: i % 4 ? '形容詞' : '動詞・四段', k: '', m: i === 1 ? ['い', 'ろ'] : ['い' + i],
      e: [['1', '例文{ことば}' + i, '出典', '訳']], r: i % 6 ? [] : [['類', 'なかま' + i, '名', [], 0]], x: [] })),
    furoku: [{ id: 'k330-fu-1', sec: '和歌の修辞', h: '付録', m: '答え' }, { id: 'k330-fu-bp-1', sec: '助動詞', h: '文法', m: '答え' }],
    kanbun: {
      k: range(6, (i) => ({ n: i + 1, sec: ['否定形', '疑問形'][i % 2], p: '不[レ]〜', y: 'ず', k: '〜ず', m: '〜しない', x: [{ e: '不[レ]知ラ', d: '知らず', j: '知らない', s: '論語' }] })),
      y: range(6, (i) => ({ n: i + 1, sec: '基本重要語', ch: '自', r: i % 2 ? [['みづかラ', '自分で'], ['おのづかラ', '自然に']] : [['より', '〜から']] })),
      g: range(4, (i) => ({ id: 'fk' + i, sec: '複合語', w: '所以', q: '読みと意味は？', ss: ['読み　ゆゑん', '意味　理由'] })),
      f: range(3, (i) => ({ id: 'sai-' + i, sec: '再読文字', p: '未ダ〈ズ〉[レ]', q: '読みは？', a: 'いまダ〜ず' })),
    },
  },
  wabun: {
    decks: [
      { key: 'tetsu', name: '鉄緑', cards: range(12, (i) => c('鉄緑 No.' + (i + 1), { jp: '和文' + i, model: 'English ' + i, no: i + 1, sec: '1〜10' })) },
      { key: 'todai', name: '東大過去問', cards: range(3, (i) => c('東大 ' + (2000 + i) + ' 第2問', { jp: '和文' + i, model: 'I go.', no: i + 1, sec: '1〜3' })) },
      { key: 'kyodai', name: '京大', cards: [c('京大 1', { jp: '和文', model: 'English' })] },
    ],
    cz: { '東大 2000 第2問': 'I {go}.' },
    files: {
      'juku-decks.json': [{ key: 'v', cards: [] }],
      'juku-add.json': { cards: [], je: [] },
      'juku-old.json': {},
      'juku-sense.json': {},
      'teppeki.json': [{ key: 'tp', name: '鉄壁', cards: range(6, (i) => ({ id: 'tp-' + String(i + 1).padStart(4, '0'), h: 'word' + i, m: i === 1 ? '名 あ；い' : '名 意味' + i })) }],
      'teppeki-s1.json': {},
    } as Record<string, unknown>,
  },
};
export type Sample = typeof SAMPLE;

export interface Ran<T> extends Cards {
  /** ページの本体の中の関数・値（names で頼んだもの） */
  fns: T;
  acc: FakeAccount | null;
  $: ReturnType<typeof dom>['$'];
  text$: ReturnType<typeof dom>['text$'];
  key: ReturnType<typeof dom>['key'];
}
export interface RunOpts<P extends PageName> {
  names?: string[];
  now?: number;
  srs?: Record<string, Rec>;
  /** SAMPLE の代わりに使うデータ（書いたところだけ置きかえる） */
  data?: Partial<Sample[P]>;
  /** 単語のデータ（英語の files）が届くまでの時間（ミリ秒） */
  slow?: number;
  /** アカウントにつなぐ（uid） */
  uid?: string;
  docs?: Map<string, Record<string, unknown>>;
}

/** ページ p の本体を動かす。中の関数は names で受け取る（ページのコードは書きかえず、最後に return を足して呼ぶだけ） */
export async function runPage<T = Record<string, never>, P extends PageName = PageName>(p: P, o: RunOpts<P> = {}): Promise<Ran<T>> {
  openHtml(p, o.now ?? at(12, 30, 20));
  if (o.srs) localStorage.setItem(p + '-cards-v1', JSON.stringify(o.srs));
  const acc = o.uid ? connectTo(o.uid, o.docs) : null;
  await import('../../src/cards/page');
  const all = await loadCards();
  const d = JSON.parse(JSON.stringify({ ...SAMPLE[p], ...o.data })) as Record<string, unknown>;
  const files = (d.files ?? {}) as Record<string, unknown>;
  const w = window as unknown as Record<string, unknown>;
  Object.assign(w, { CHIRI: d, ICHIMON: d, K330: d, WABUN: { ...d, url: (n: string) => n } });
  vi.stubGlobal('fetch', async (url: string) => (o.slow && (await new Promise((r) => setTimeout(r, o.slow))), { ok: url in files, status: url in files ? 200 : 404, json: async () => files[url] }));
  const fns = new Function(scriptOf(p) + '\nreturn { ' + (o.names ?? []).join(', ') + ' };')() as T;
  await wait(20);
  return { ...all, ...dom(), fns, acc };
}
export { DAY };

/** 記録 recs だけを入れて f を動かし、f が変えた記録を recs に戻す（ページの、前の記録を引き継ぐ処理を確かめる） */
export function withRecs<R>(page: { SRS: Record<string, Rec> }, recs: Record<string, object | undefined>, f: () => R): R {
  const put = (to: Record<string, object | undefined>, from: Record<string, object | undefined>) => {
    for (const k of Object.keys(to)) delete to[k];
    Object.assign(to, from);
  };
  put(page.SRS, recs);
  const out = f();
  put(recs, page.SRS);
  return out;
}
