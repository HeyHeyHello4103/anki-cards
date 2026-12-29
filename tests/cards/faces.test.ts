// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeCards, type PageName } from './harness';
import { runPage, SAMPLE, type Sample } from './page';

/**
 * 全部の種類のカードの面（表と答え）と一覧が、2026-12-30 に確かめた形のままか（__snapshots__/faces.test.ts.snap）。
 * 確かめたとき：同じカードを前の版（関数にまとめる前）と新しい版で1枚ずつ比べて、違いは0だった。
 * わざと見た目を変えたときは、違いを読んでから `npx vitest run tests/cards/faces.test.ts -u` で書き直す。カードは作りもの（本の中身ではない）
 */
const w = (id: string, more: object = {}) => ({ id, jp: '和文 <' + id + '>', model: 'Model ' + id, sec: '1〜10', ...more });
const juku = (id: string, more: object = {}) => ({ id, h: 'phrase ' + id, m: '意味 ' + id, e: 'I {gave it up}.', j: '私は{それをやめた}。', imp: 'B', sec: '句動詞', q: '', ...more });
const tango = (id: string, more: object = {}) => ({ id: 'tp-' + id, h: 'word' + id, m: '名 意味' + id, ...more });
const bun = (e: string, i: number) => ({ i, e, d: '書き下し' + e, j: '訳' + i, s: '出典' + i });
const DATA: { [P in PageName]: Partial<Sample[P]> } = {
  wabun: {
    decks: [
      { key: 'tetsu', name: '鉄緑', cards: [w('鉄緑 No.1', { no: 1, fixed: true }), w('鉄緑 No.2', { sec: '11〜20' })] },
      { key: 'todai', name: '東大過去問', cards: [w('東大 2000 第2問', { no: 1 }), w('東大 2001 第2問', { no: 2 })] },
      { key: 'kyodai', name: '京大', cards: [w('京大 1')] },
    ],
    cz: { '東大 2000 第2問': "I {don't know} the {man}." },
    files: {
      'juku-decks.json': [
        { key: 'v', cards: [juku('give_up'), juku('mid', { imp: 'A', sec: '比較' }), juku('no_info'), juku('two')] },
        { key: 'k', cards: [juku('give_up', { h: '2つ目のデッキの同じカード' }), juku('last', { imp: 'C' })] },
      ],
      'juku-old.json': { no_info: { sec: '取り違え注意', imp: 'A', q: '東大 2回・8大学 9回', n: 'ポイント & 注意' }, two: { sec: '並びにない区分', imp: 'A' } },
      'juku-add.json': {
        cards: [juku('add_1', { imp: 'A', x: [['東大 2020', 'He {did} it.'], ['京大 2019', 'She {did} it.']] }), juku('je_only', { only: 'je' }), juku('z', { imp: '' })],
        je: [{ id: 'je_only', imp: 'B', q: '3回' }, { id: 'give_up', imp: 'A', q: '12回' }, { id: 'ない', imp: 'A', q: '' }],
      },
      'juku-sense.json': { two: [{ m: '1つ目', e: 'One {two}.', j: '{1}。' }, { m: '2つ目' }, { m: '3つ目', e: 'Three {two}.', j: '{3}。' }] },
      'teppeki.json': [{ key: 'tp', name: '鉄壁', cards: ['0001', '0059', '0060', '0500', '0513', '1813', '1814', '1999', '2000', '2001', '2300'].map((n) => tango(n, n === '0060' ? { m: '名 い；ろ', n: '前からのメモ' } : {})) }],
      'teppeki-s1.json': {
        extras: { 'tp-0001': { m: '名 本の語義；形 別の語義', n: '語源 <x>' }, 'tp-0060': { n: '上書きしない', pic: 'viv' }, 'tp-0513': { pic: 'ない絵' }, 'tp-9999': { n: 'ないカード' } },
        hidden: { 'tp-0500': 1 },
        add: [
          { after: 'tp-0001', id: 'tp-0001a', h: 'added', m: '足した語', n: 'メモ', pic: 'chain' },
          { after: 'tp-0060', id: 'tp-0060a', h: 'section', m: '区分つき；2つ目', sec: '#26〜#30' },
          { after: 'tp-2300', id: 'tp-2300a', h: 'late', m: '区分の前の名前がない語' },
          { after: 'tp-0500', id: 'tp-0500a', h: 'none', m: '前のカードがない' },
          { after: 'tp-0059', id: 'tp-0060', h: 'dup', m: '同じ id がもうある' },
        ],
        decks: [
          { key: 'tp_ex', name: '鉄壁', label: '和英', parent: 'tp', cards: [{ id: 'tp-e1', t: 'ex', sec: '#7', h: 'word', m: '意味', e: "It's {o'clock now}.", j: '今<何時>' }, { id: 'tp-e2', t: 'ex', sec: '', h: 'w2', m: '意味2', e: '{R&D} <a> {b’s c-d}.', j: '区分なし', n: 'メモ' }] },
          { key: 'orphan', name: '親がない', parent: 'ない', cards: [tango('x')] },
        ],
      },
    },
  },
  kobun330: {
    words: [
      { n: 1, c: 1, w: 'おもて', p: '名詞', k: '面', m: ['顔'], e: [['1', '色の{面《おもて》}に出づ', '徒然草', '顔色に出る']], r: [], x: [] },
      { n: 2, c: 3, w: 'たまふ', p: '動詞・四段・尊敬語', k: '給ふ', m: ['お与えになる', 'お〜になる'], e: [['2', '{たまふ}人', '源氏物語', 'なさる人'], ['1・2', '物{たまへ}', '', '']], r: [['類', 'たぶ', '動四', [], 0], ['対', 'まうす', '動四', ['申し上げる', 'お〜する'], 0], ['', 'おもて', '名', [], 1]], x: [[1, '{申す}こと', '枕草子', '申すこと']] },
    ],
    furoku: SAMPLE.kobun330.furoku,
    kanbun: {
      k: [
        { n: '1', sec: '否定形', p: '{不}[レ]〜', y: '〜ず', k: '〜ず', m: '〜しない', memo: 'ポイント1', q: '（打消）', x: [bun('{不}[レ]知ラ', 1), bun('{不}[レ]見', 2)] },
        { n: '90', sec: '抑揚形', p: '況ンヤ〜{乎}', y: 'いはンヤ〜ヲや', k: '況んや〜をや', m: 'まして〜は', q: '（例文のない句形）', x: [] },
        { n: '91', sec: '疑問形', p: '一二三四五六七八九十甲乙丙', y: '長い句形', k: '', m: '1列に収まらない', x: [] },
        { n: '92', sec: '使役形', p: '使', y: '長い例文', k: '', m: '1列に収まらない', x: [bun('一二三四五六七八九十甲乙丙丁', 1)] },
      ],
      y: [
        { n: '1', sec: '基本重要語', ch: '以', r: [['もつテ', 'それで']], memo: 'ポイントy', x: [bun('{以}ツテ[レ]之ヲ', 1)] },
        { n: '2', sec: '名詞', ch: '自', r: [['みづかラ', '自分で'], ['おのづかラ', '自然に'], ['より', '〜から']], x: [bun('{自}ラ知ル', 1), bun('{自}リ[レ]此', 3)] },
        { n: '3', sec: '名詞', ch: '見', r: [['みル・みユ', '見る'], ['あらはル', '現れる']], x: [bun('{見}一二三四五六七八九十甲乙丙', 2)] },
      ],
      g: [
        { id: 'fk01', sec: '複合語', w: '所以', q: '読みと意味は？', ss: ['読み　ゆゑん', '意味　理由'], ex: bun('{所以}ナリ', 0), memo: 'ポイントg' },
        { id: 'fk02', sec: '常識語・人', w: '八文字は大きい字', q: '意味は？', ss: ['漢文での意味　A', '日本語での意味　B'] },
        { id: 'fk04', sec: '常識語・人', w: '九文字だと小さい字', q: '意味は？', ss: ['読み　く', '意味　小さい字'] },
        { id: 'fk03a', sec: '複合語', w: '為人（ひととなり）', q: '意味は？', ss: ['読み　ひととなり', '意味　人柄'], ex: bun('{為人}', 0) },
        { id: 'fk03b', sec: '複合語', w: '為人（ひとのために）', q: '意味は？', ss: ['読み　ひとのためニ', '意味　人のために'], ex: bun('{為}[レ]人ノ', 0) },
      ],
      f: [{ id: 'sai-1', sec: '再読文字', p: '未ダ〈ズ〉[レ]', q: '読みは？', a: 'いまダ〜ず', ex: [bun('{未}ダ[レ]知ラ', 0)] }, { id: 'n1', sec: '漢数字', p: '一二三四五六七', q: '長い字は？', a: '1列に収まらない' }],
    },
  } as unknown as Partial<Sample['kobun330']>,
  chiri: {
    data: {
      decks: [
        { key: 'print', name: '地理プリント 一問一答', group: '地理プリント', cards: [
          { id: 'c1', sheet: 'プリント1', sec: '第1章', no: 3, q: '問 <1>', a: '答え', n: 'メモ & 注意' }, { id: 'c2', sheet: 'プリント1', sec: '第1章', q: '答えが2つ', a: 'あ・い', ss: ['あ', 'い'] }, { id: 'c3', sheet: 'プリント2', sec: '第2章', q: '地図つき', a: '答え', map: 'm1' }, { id: 'c4', sheet: 'プリント2', sec: '第2章', q: 'この国は？', a: 'エチオピア', fig: { t: 'pyr', m: Array.from({ length: 18 }, (_, i) => 18 - i), f: Array.from({ length: 18 }, (_, i) => 17 - i) } }] },
        { key: 'map', name: '地図から答える', parent: 'print', cards: [
          { id: 'm1', t: 'map', sheet: '日本', sec: '地図・自然環境', q: '印の山脈は？', a: '飛騨山脈', map: 'm1', refs: [{ sheet: 'プリント1', no: 2, q: '別の問い', a: 'ほか' }, { sheet: 'プリント1', no: 5, q: '高い山脈は？', a: '3000m級の飛騨山脈' }], n: 'メモ' }, { id: 'm2', t: 'map', sheet: '世界', sec: '資源・産業', q: '印の国は？', a: 'チリ', map: 'm1', refs: [{ sheet: 'プリント3', no: 1, q: '銅が多い国は？', a: 'チリ' }] }] },
        { key: 'koku', name: '国の特徴', group: '国', cards: [
          { id: 'k1', t: 'cf', sheet: 'アジア', sec: 'アジア', q: 'タイの農業', name: 'タイ', f: '農業', a: '米・ゴム', ss: ['米', 'ゴム'], lmap: 'm1', map: 'm2' }, { id: 'k2', t: 'cf', sheet: 'アジア', sec: 'アジア', q: '韓国と日本', name: '韓国', f: '日本と', a: '半導体', map: 'm1' }, { id: 'k3', t: 'country', sheet: '欧州', sec: '欧州', q: 'スイス', a: '', rows: [['自然', ['アルプス', '高地']], ['産業', ['時計']]] }] },
      ],
    } as unknown as Sample['chiri']['data'],
    maps: {
      regions: { r: { name: '日本', w: 100, h: 60, land: 'M0 0L9 9Z', lakes: '', borders: '' } },
      items: {
        m1: { r: 'r', s: [{ t: 'cty', d: 'M1 1L2 2Z' }, { t: 'pt', x: 10, y: 20 }, { t: 'pt', x: 11, y: 21, r: 3 }, { t: 'ring', x: 12, y: 22 }, { t: 'line', p: '1,2 3,4', w: 2, c: 'blue' }, { t: 'line', p: '5,6 7,8', w: 1 }, { t: 'area', p: '1,1 2,2 3,1' }] },
        m2: { r: 'r', b: 'm1', s: [{ t: 'pt', x: 1, y: 2 }], l: [{ x: 5, y: 6, w: 20, s: '山脈\n<北>', ln: [1, 2, 3, 4] }, { x: 7, y: 8, w: 10, f: 12, s: '川' }] },
      },
    } as unknown as Sample['chiri']['maps'],
  },
  ichimon: { data: { decks: [{ key: 'bio', name: '生物', group: '理科', skips: [{ sec: '遺伝', ex: '2026 本試', qn: '第1問', why: '読み取り', src: '根拠' }, { sec: '生態', ex: '2025 本試', qn: '第2問', why: '計算', src: '' }],
    cards: [{ id: 'b1', sec: '遺伝', ex: '2026 本試', qn: '第1問', sheet: '2026 本試 第1問', q: '問 <1>', a: '答え', n: 'メモ', src: '根拠の文' }, { id: 'b2', sec: '生態', ex: '2025 本試', qn: '第2問', sheet: '2025 本試 第2問', q: '答えが2つ', a: 'あ・い', ss: ['あ', 'い'] }] }] } as unknown as Sample['ichimon']['data'] },
};

afterEach(closeCards);

describe('一覧の検索は、メモ・例文・訳・根拠の文でも見つかる', () => {
  it.each([
    ['wabun', 'tp', { '語源': ['tp-0001'], '前からの': ['tp-0060'], '意味2000': ['tp-2000'], undefined: [] }],
    ['wabun', 'tp_ex', { '今<何時': ['tp-e1'], "o'clock now": ['tp-e1'], '区分なし': ['tp-e2'], undefined: [] }],
    ['wabun', 'tetsu', { 'model 鉄緑 no.2': ['鉄緑 No.2'], '和文': ['鉄緑 No.1', '鉄緑 No.2'], 'no.1 1 鉄緑': ['鉄緑 No.1'], undefined: [] }],
    ['wabun', 'v', { 'three two': ['two'], '意味 add': ['add_1'], undefined: [] }],
    ['kobun330', 'k330', { '【給ふ】': ['k330-002'], '〔対〕まうす': ['k330-002'], undefined: [] }],
    ['kobun330', 'k330ex', { '面に出づ': ['k330-e001-1'], '枕草子': [], '申すこと': ['k330-x002-1'], '顔色に': ['k330-e001-1'], undefined: [] }],
    ['kobun330', 'kb', { 'no.1': ['kb-e001-1', 'kb-e001-2'], '出典2': ['kb-e001-2'], '〜しない': ['kb-e001-1', 'kb-e001-2'], 'まして': ['kb-090'], undefined: [] }],
    ['kobun330', 'kby', { '以': ['kb-y01'], '自然に': ['kb-y02~g0'], undefined: [] }],
    ['kobun330', 'kbg', { '人柄': ['kb-g-fk03'], '書き下し所以': ['kb-g-fk01'], undefined: [] }],
    ['chiri', 'print', { 'メモ &': ['c1'], 'プリント2': ['c3', 'c4'], undefined: [] }],
    ['chiri', 'map', { '銅が': ['m2'], undefined: [] }],
    ['ichimon', 'bio', { 'メモ': ['b1'], '根拠の文': ['b1'], '2025 本試': ['b2'], undefined: [] }],
  ] as [PageName, string, Record<string, string[]>][])('%s %s', async (p, dk, want) => {
    const c = await runPage(p, { data: DATA[p] as never });
    c.st.deckKey = dk;
    const got = Object.fromEntries(Object.keys(want).map((q) => { c.st.listQ = q; return [q, c.mod.page.list().cards.map((x) => x.id)]; }));
    expect(got).toEqual(want);
  });
});

describe('ページごとの決まり（openPage に渡すもの）', () => {
  it.each(Object.keys(SAMPLE) as PageName[])('%s', async (p) => {
    const c = await runPage(p, { data: DATA[p] as never }), g = c.mod.page, ds = g.decks(), all = ds.flatMap((d) => d.cards);
    const byCard = (f: (x: (typeof all)[number]) => unknown) => Object.fromEntries(c.screen.groupBy(all, (x) => String(f(x))).map(([k, xs]) => [k, xs.map((x) => x.id).join('、')]));
    expect({
      app: g.app, docs: g.docs, shards: g.shards, solidMark: g.solidMark, fixWindows: g.fixWindows, levelAt: g.levelAt, report: g.report, imps: g.imps, mainLabel: g.mainLabel, emptyNote: g.emptyNote,
      デッキごと: ds.map((d) => [d.key, g.hidden(d), g.limKey(d.key), g.byImp(d.key), g.searchHint?.(d.key)]),
      定着の日数: byCard(g.solidIv), 続けて覚えたときの最低の日数: byCard(g.keepIv), 日ならしの組: byCard(g.groupOf), 重要度: byCard(g.impOf), 答えの呼び名: byCard(g.partName),
      日ならしのキー: all.map((x) => g.levelKeys(x).map((k) => k + ' → ' + g.levelSplit(k)).join('、')),
      記録のキー: all.map((x) => [g.recKey(x), ...g.senses(x).map((_, i) => g.senseKey(x, i))].join('、')),
      上のデッキの列: g.rows().map((r) => [r.label, r.note, ...r.items.map((x) => ('key' in x ? x.key : x))]),
    }).toMatchSnapshot();
    if (p === 'chiri') expect(document.querySelector('#rg-r')?.outerHTML).toMatchSnapshot('地図の下絵');
  });
  it('英語（wabun）：単語のデータを待つあいだも、はじめからあるデッキは使える。届いたらボタンが使えるようになる', async () => {
    const c = await runPage('wabun', { data: { ...DATA.wabun, files: { ...DATA.wabun.files, 'teppeki-s1.json': {} } } as never, slow: 300 });
    const names = () => [...document.querySelectorAll<HTMLButtonElement>('#decks button')].filter((b) => /[^‹›\s]/.test(b.textContent ?? '')).map((b) => (b.disabled ? '×' : '○') + b.textContent!.replace(/全.*/, '').trim());
    expect(names()).toEqual([...['鉄壁 英和', '和訳表現', '鉄壁 和英', '英訳表現'].map((n) => '×' + n + '読み込み中…'), '○鉄緑', '○東大過去問']);
    expect(c.text$('#card')).toContain('和文');
    await vi.advanceTimersByTimeAsync(400);
    expect(names()).toEqual(['○鉄壁', '○和訳表現', '○英訳表現', '○鉄緑', '○東大過去問']);   // 和英のデータがなければ、待っているボタンを外し、英和とも書かない
    expect(c.mod.page.decks().map((d) => d.key)).toEqual(['tetsu', 'todai', 'kyodai', 'v', 'v_je', 'tp']);
  });
});

describe('カードの面と一覧の形', () => {
  it.each(Object.keys(SAMPLE) as PageName[])('%s', async (p) => {
    const c = await runPage(p, { data: DATA[p] as never }), { $ } = c;
    const html = (id: string) => ($(id) as HTMLElement).innerHTML.replace(/></g, '>\n<');
    for (const d of c.mod.page.decks()) {
      expect({ key: d.key, name: d.name, kind: d.kind, label: d.label, parent: d.parent, cards: d.cards }).toMatchSnapshot(d.key + ' のデッキ');
      for (const form of c.mod.page.hidden(d) ? [] : [0, 1]) {
        c.st.deckKey = d.key;
        c.today.buildQueue();
        c.screen.render();
        const btn = [...document.querySelectorAll<HTMLElement>('.frow')].find((r) => r.querySelector('.flab')?.textContent === '形式')?.querySelectorAll('button')[form];
        if (form && !btn) continue;
        btn?.click();
        $('#mList').click();
        expect(html('#list')).toMatchSnapshot([d.key, '一覧', form].join(' '));
        $('#mAll').click();
        for (const card of d.cards) {
          $('#card').click();   // めくった後。表の文字も入っている
          expect(html('#card')).toMatchSnapshot([d.key, card.id, form].join(' '));
          $('#next').click();
        }
      }
    }
  });
});
