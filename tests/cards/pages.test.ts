// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { shardOf } from '../../src/lib/cardCore';
import { PAGES, at, closeCards, htmlOf, rec, scriptOf, wait } from './harness';
import { runPage } from './page';

// 単語帳の4ページ（英語・古文漢文・地理・一問一答）で同じところ。ページの本体を作りもののカードで動かして確かめる
afterEach(closeCards);

/** 記録の置き場所。変えると前の記録が読めなくなるので、ここに固定で書く */
const STORE = {
  wabun: { local: 'wabun-cards', docs: '', shards: 16, legacy: 'srs' },
  kobun330: { local: 'kobun330-cards', docs: 'k330-', shards: 16, legacy: undefined },
  chiri: { local: 'chiri-cards', docs: 'chiri-', shards: 4, legacy: undefined },
  ichimon: { local: 'ichimon-cards', docs: 'ichimon-', shards: 4, legacy: undefined },
} as const;

describe('記録の置き場所（変えると前の記録が読めなくなる）', () => {
  it.each(PAGES)('%s：端末の控えとアカウントの文書の名前', async (p) => {
    const s = STORE[p];
    const c = await runPage(p, { uid: 'u1' });
    expect([c.mod.page.app, c.mod.page.docs, c.mod.page.shards, c.mod.page.legacyDoc]).toEqual([s.local, s.docs, s.shards, s.legacy]);
    c.key('w');
    c.key('f');
    c.records.pushNow();
    await wait(50);
    const [k] = Object.keys(c.SRS);
    expect(JSON.parse(localStorage.getItem(s.local + '-v1') ?? '{}')).toHaveProperty([k]);
    expect(c.acc?.docs.get(s.docs + 'srs-' + shardOf(k, s.shards))?.cards).toHaveProperty([k]);
    expect(c.limits.limitsKey()).toBe(s.local + '-limits');
    await c.limits.limits.set('d', { n: 5 });
    expect(c.acc?.docs.has(s.docs + 'limits')).toBe(true);
    expect(JSON.parse(c.backup.exportText())).toMatchObject({ app: s.local, v: 1 });
  });
  it.each(PAGES)('%s：端末の記録を消す・直接書きかえる処理はない', (p) => {
    expect(scriptOf(p)).not.toMatch(/localStorage|removeItem|\.clear\(|sessionStorage/);
    expect(scriptOf(p)).not.toMatch(/delete SRS|SRS = /);
  });
});

describe('どのページも、共通の関数（src/cards/）だけで動く', () => {
  it.each(PAGES)('%s：page.ts を bridge.ts より前に1回だけ読む（ページの本体は、bridge.ts がカードを開いてから動かす）', (p) => {
    const src = [...htmlOf(p).matchAll(/<script type="module" src="([^"]*)"/g)].map((m) => m[1]);
    expect(src.slice(0, 2)).toEqual(['/src/cards/page.ts', `/src/${p}/bridge.ts`]);
    // 残りは、新しい版の読み込み直し・ページの名前（ホームで変えられる）・「ホームへ戻る」の動き（全ページ共通）。英語は、新しい版の確かめを bridge.ts に書いている
    expect(src.slice(2)).toEqual([...(p === 'wabun' ? [] : ['/src/lib/pageVersion.ts']), '/src/lib/pageNameApply.ts', '/src/lib/homeLinkPage.ts']);
  });
  it.each(PAGES)('%s：「ホームへ戻る」に、ページに直に書いた処理を付けない（動きは src/lib/homeLink.ts の1つだけ）', (p) => {
    expect(htmlOf(p)).toContain('<a class="home" href="../">');
    expect(htmlOf(p)).not.toMatch(/history\.back|currentScript/);
  });
  it('同じ名前の関数を、2つのページに書かない（共通の関数に移す）', () => {
    // ページごとに中身の違うもの。ここに足すときは、共通の関数にできないかを先に考える
    const OWN = new Set(['face', 'list', 'rows', 'senses', 'tangoFace', 'tangoList']);
    const names = PAGES.map((p) => new Set([...scriptOf(p).matchAll(/^(?:async )?function (\w+)|^const (\w+) = (?:async )?(?:\([^)]*\)|\w+) =>/gm)].map((m) => m[1] || m[2])));
    const twice = [...new Set(names.flatMap((n) => [...n]))].filter((n) => names.filter((x) => x.has(n)).length > 1);
    expect(twice.filter((n) => !OWN.has(n))).toEqual([]);
  });
  it('画面の部品（id）は4ページで同じ。押すところはどれも type="button" かカードのボタン', () => {
    const IDS = ['decks', 'filters', 'mDue', 'mAll', 'mList', 'limBtn', 'limNow', 'count', 'prog', 'stats', 'card', 'lsearch', 'q', 'list', 'grade', 'g0', 'g1', 'g2', 'gsub', 'gfix', 'nav', 'prev', 'next', 'undo', 'sync', 'exp', 'recIn', 'expBox', 'expTx', 'expCopy', 'expSave', 'expMsg', 'recInBox', 'recInTx', 'recInGo', 'recInPick', 'recInFile', 'recInMsg'];
    for (const p of PAGES) for (const id of IDS) expect(htmlOf(p).split(`id="${id}"`).length, p + ' ' + id).toBe(2);
    for (const p of PAGES) expect(htmlOf(p).match(/<a class="home" href="[^"]*"/g), p).toEqual(['<a class="home" href="../"']);   // 記録を送ってから移る（src/cards/input.ts の wireHome）
  });
  it('カードの下のボタン・記録の欄の HTML は、4ページで同じ文字（カードの呼び方だけ違う）', () => {
    const part = (p: string, from: string, to: string) => {
      const s = htmlOf(p), a = s.indexOf(from);
      return s.slice(a, s.indexOf(to, a)).replaceAll(p + '-cards', '〇〇').replace(/×にした(意味|答え)/, '×にした')
        .replace(/ *<!--.*?-->\n/gs, '').replace(/ *<div class="note">出典：.*<\/div>\n/, '');   // 地理だけ、カードの出典を書いている
    };
    for (const [from, to] of [['<section class="prog"', '<div class="lsearch"'], ['<div class="grade" id="grade"', '<script type="text/x-']] as const) {
      const want = part('chiri', from, to);
      expect(want.length).toBeGreaterThan(50);
      for (const p of PAGES) expect(part(p, from, to), p).toBe(want);
    }
  });
});

/** 答えが出ているカードを「できた」にする（意味が2つ以上あれば、全部○にして次へ） */
const solve = (c: { st: { sense: { ss: unknown[] } | null }; key: (k: string) => void }): void => {
  c.st.sense?.ss.forEach(() => c.key('d'));
  c.key('Enter');
};

describe('画面の決まり', () => {
  it.each(PAGES)('%s：前の形の部品（折り返すデッキの表・種類の行・前の上限の欄）が残っていない', (p) => {
    const s = htmlOf(p);
    expect(s).not.toMatch(/\.decks\{display:grid|\.decks:has\(> :only-child\)/);
    for (const id of ['tkRow', 'tks', 'secRow', 'impRow', 'dirRow', 'newper', 'revper', 'solidper', 'revSecRow', 'revSecs', 'revNow']) expect(s, id).not.toContain(`id="${id}"`);
    expect(s).toContain('<div class="filters" id="filters"></div>');
  });
  it.each(PAGES)('%s：評価のボタンにキーを書く。案内のないときは、その行を空けない', (p) => {
    const s = htmlOf(p);
    expect([...s.matchAll(/<kbd class="kb">([^<]*)<\/kbd>/g)].map((m) => m[1])).toEqual(['A', 'S', 'D・Enter', 'D・→・Enter', 'F', 'A', 'D', 'Backspace']);
    expect(s).toContain('.fchint:empty{display:none}');
  });
  it.each(PAGES)('%s：どのカードも、表・答え・一覧に「undefined」などが出ない', async (p) => {
    const c = await runPage(p);
    for (const d of c.mod.page.decks()) {
      for (const card of d.cards) {
        const f = c.mod.page.face(card, c.senses.senseCard(card)), html = f.where.join('　') + f.front + (f.ask ?? '') + f.ans.join('');
        expect(html, card.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(f.front.replace(/<[^>]*>/g, ''), card.id).not.toBe('');
        expect(f.ans.join('').replace(/<[^>]*>/g, ''), card.id).not.toBe('');
      }
      c.st.deckKey = d.key;
      c.st.mode = 'list';
      const list = c.mod.page.list();
      expect(list.html, d.key).not.toMatch(/undefined|NaN|null|\[object/);
      expect(list.cards, d.key).toHaveLength(d.cards.length);
    }
  });
});

describe('どのページも、同じ動きをする', () => {
  it.each(PAGES)('%s：開く → 解く → 終わる → 1つ戻る → 開き直しても続きから', async (p) => {
    const c = await runPage(p);
    expect(c.text$('#card')).not.toMatch(/読み込|undefined/);
    await c.limits.limits.set(c.mod.page.limKey(c.st.deckKey), { n: 3 });
    c.screen.restart();
    const n = c.st.queue.length;
    expect(n).toBe(3);
    for (let i = 0; i < n; i++) {
      c.key('w');
      expect(c.$('.fcans').textContent).not.toBe('');
      solve(c);
    }
    expect(c.text$('#card')).toContain('今日の復習は終わりました');
    expect(c.text$('.ptoday')).toBe('今日の分完了');
    const done = JSON.stringify(c.SRS);
    c.key('Backspace');
    expect(c.st.flipped).toBe(true);
    solve(c);
    expect(JSON.parse(done)).toEqual(c.SRS);
    c.$('#mAll').click();
    c.key('ArrowRight');
    const again = await runPage(p);
    expect([again.st.mode, again.st.allPos]).toEqual(['all', 1]);
    expect(again.SRS).toEqual(JSON.parse(done));
  });
  it.each(PAGES)('%s：一覧・検索・絞り込みの行が出る。どのデッキを押しても止まらない', async (p) => {
    const c = await runPage(p);
    const n = document.querySelectorAll('.deck:not([disabled])').length;
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      document.querySelectorAll<HTMLElement>('.deck:not([disabled])')[i].click();
      expect([...document.querySelectorAll('#filters .flab')].map((x) => x.textContent)).toEqual(['形式', '区分', '重要度', '定着度']);
      c.$('#mList').click();
      const rows = document.querySelectorAll('#list .lrow').length;
      if (c.decks.curCards().length) expect(rows).toBeGreaterThanOrEqual(c.decks.curCards().length);
      c.st.listQ = '絶対にない文字';
      c.screen.drawList();
      expect(c.text$('#list')).toContain('見つかりませんでした');
      c.st.listQ = '';
      c.$('#mDue').click();
    }
  });
  it.each(PAGES)('%s：前のページの記録（夜0時の復習日・意味ごとの記録）もそのまま読む。開いただけで減らない', async (p) => {
    const first = await runPage(p);
    const ids = first.decks.cardsOf(first.st.deckKey).slice(0, 4).map((x) => first.mod.page.recKey(x));
    closeCards();
    const srs = { ...Object.fromEntries(ids.map((id, i) => [id, rec({ due: at(1, 10 + i, 0), iv: 20, last: at(12, 21, 12) })])), [ids[1] + '~s0']: rec({ due: at(1, 11), iv: 20 }), 消えたカード: rec({ due: at(1, 10, 4) }) };
    const c = await runPage(p, { srs });
    expect(Object.keys(c.SRS).sort()).toEqual(Object.keys(srs).sort());
    for (const [k, r] of Object.entries(c.SRS)) {
      expect(new Date(r.due).getHours()).toBe(4);
      expect(r.last).toBe(srs[k].last);
    }
  });
  it.each(PAGES)('%s：カードを読み込めないときは、そう書く', async (p) => {
    if (p === 'wabun') {   // はじめからあるデッキは使えて、読み込めない分だけ知らせる
      const c = await runPage(p, { data: { files: {} } });
      expect(c.text$('#decks')).toContain('読み込めなかったカードがあります。ページを開き直してください。');
      expect(c.today.curCard()).not.toBeNull();
      return;
    }
    const c = await runPage(p, { data: { chiri: { data: null }, ichimon: { data: null }, kobun330: { words: null, furoku: null } }[p] as never });
    expect(document.body.textContent).toContain('カードを読み込めませんでした。ページを開き直してください。');
    expect(c.text$('#decks')).not.toContain('読み込み中');
    expect(c.SRS).toEqual({});
  });
});
