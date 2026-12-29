// @vitest-environment jsdom
import fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { check } from '../tools/ichimon-data.mjs';
import { portalGroups } from '../src/pages/Portal';
import { closeCards } from './cards/harness';
import { runPage } from './cards/page';

// 共通テスト 一問一答カード（ichimon/。docs/ICHIMON.md）
const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
afterEach(closeCards);
const page = read('ichimon/index.html');
const bridge = read('src/ichimon/bridge.ts');
const kke1 = read('src/lib/kke1CardPage.ts');
const common = read('src/lib/bridgeCommon.ts');

describe('共通テスト 一問一答カード：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-ichimon"）', () => {
    expect(page).toContain('<script type="text/x-ichimon" id="app">');
    expect(page).toContain('src="/src/ichimon/bridge.ts"');
    expect(page).toContain('window.__ichimonReady = r;');
    expect(page).toContain('window.ICHIMON.data.decks');
  });
  it('記録は地理と別の場所に置く（この端末・アカウントとも）', () => {
    expect(page).toContain('app: "ichimon-cards", docs: "ichimon-", shards: 4,');   // 置き場所は tests/cards/pages.test.ts
    expect(page).not.toMatch(/chiri-srs|\/chiri-|chiri-cards-v1|window\.CHIRI/);
    expect(bridge).toContain("sub: 'ichimon',");
    expect(bridge).toContain('drop: /^ichimon-/,');
    expect(kke1).toContain('pageDocRef(uid, page.sub, docName(path, page.drop))');
    expect(common).toContain("doc(db, 'users', uid, sub, name)");
  });
  it('鍵は過去問演習と同じ catalog/kakomon、端末には ichimon-key:{uid} で覚える', () => {
    expect(common).toContain("doc(db, 'catalog', 'kakomon')");
    expect(bridge).toContain("keyPrefix: 'ichimon-key:',");
    expect(kke1).toContain('const keyLs = (uid: string) => page.keyPrefix + uid;');
    expect(kke1).toContain("fetch('data.bin', { cache: 'no-cache' })");
  });
  it('地図・人口ピラミッド・取り込み欄は持たない。勉強ホームへ戻るリンクはある', () => {
    expect(page).not.toMatch(/mapSVG|pyrSVG|injectMaps|setupImport|id="mig"/);
    expect(page).toContain('<a class="home" href="../">');
    expect(page).toContain('id="sync"');
  });
  it('一覧の下に、カードにしなかった根拠を出す。区分・検索で絞れる', async () => {
    const c = await runPage('ichimon');
    c.$('#mList').click();
    expect(c.text$('.lskip')).toMatch(/カードにしなかった根拠（1）.*2026 本試 第1問.*読み取り.*根拠/s);
    c.st.listQ = '読み取り';
    c.screen.drawList();
    expect(c.text$('.lskip')).toContain('（1）');
    c.st.listQ = 'b3の問題';
    c.screen.drawList();
    expect(document.querySelector('.lskip')).toBeNull();
    c.st.listQ = '';
    c.SEC.bio = ['進化'];
    c.screen.drawList();
    expect(document.querySelector('.lskip')).toBeNull();
  });
});

describe('共通テスト 一問一答カード：入口', () => {
  it('試作のあいだは管理者にだけ出す', () => {
    const mine = (admin: boolean) => portalGroups(admin).flatMap((g) => g.pages).filter((p) => p.href === './ichimon/');
    expect(mine(true)).toHaveLength(1);
    expect(mine(false)).toHaveLength(0);
  });
  it('ビルドの入口に入っている', () => {
    expect(read('vite.config.ts')).toContain("ichimon: fileURLToPath(new URL('./ichimon/index.html', import.meta.url)),");
  });
});

describe('共通テスト 一問一答カード：データの確かめ', () => {
  const card = (id: string, extra = {}) => ({ id, q: '問', a: '答', sec: '分野', sheet: '2026 本試 第1問 問1', ex: '2026 本試', qn: '第1問 問1', ...extra });
  const data = (cards: object[], skips?: object[]) => ({ v: 1, decks: [{ key: 'bio', name: '生物', group: '理科', cards, ...(skips ? { skips } : {}) }] });
  it('正しい形なら枚数を返す', () => {
    expect(check(data([card('b2026m-1-1_g0_1'), card('b2026m-1-1_p_1', { ss: ['1', '2'] })], [{ k: 'b2026m-1-2#0', src: '根拠', why: '読み取り', sec: '分野' }]))).toBe(2);
  });
  it('カードIDの重なり・使えない文字・項目が1つの ss・空の表・形の違うカードにしなかった根拠は止める', () => {
    expect(() => check(data([card('x'), card('x')]))).toThrow();
    expect(() => check(data([card('b2026m#1')]))).toThrow();
    expect(() => check(data([card('x', { ss: ['1'] })]))).toThrow();
    expect(() => check(data([card('x', { q: '' })]))).toThrow();
    expect(() => check(data([card('x')], [{ k: 'a', src: '根拠' }]))).toThrow();
    expect(() => check({ v: 1, decks: [] })).toThrow();
  });
});
