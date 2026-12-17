import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error tools は JavaScript（型なし）
import { formatYoubou, fromRest, jst, KINDS, logIds, pendingYoubou } from '../tools/youbou-lib.mjs';
import { youbouPages } from '../src/pages/Portal';
import { makeYoubou, PAGE_ANY, PAGE_MAX, readPrefill, YOUBOU_COL, YOUBOU_KINDS, YOUBOU_MAX } from '../src/lib/youbou';

// サイトへの要望（docs/YOUBOU.md）
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const rules = read('firestore.rules');
const block = rules.split('match /youbou/{id} {')[1]?.split('\n    }\n')[0] ?? '';
const PAGES = youbouPages(true).map((p) => p.value);

describe('要望を送る：中身を作る', () => {
  const f = { kind: 'feature', page: PAGE_ANY, text: '  一覧に解いた日も出してほしい  ' };

  it('前後の空白を取り、決まった項目だけにする（at は送るときにサーバーの時刻）', () => {
    expect(makeYoubou(f, PAGES)).toEqual({ kind: 'feature', page: PAGE_ANY, text: '一覧に解いた日も出してほしい', st: 'new' });
  });
  it('中身が空・長すぎるときは日本語の一言で止める', () => {
    expect(() => makeYoubou({ ...f, text: ' \n ' }, PAGES)).toThrow('要望の中身を書いてください。');
    expect(() => makeYoubou({ ...f, text: 'あ'.repeat(YOUBOU_MAX + 1) }, PAGES)).toThrow(/1000字まで/);
    expect(makeYoubou({ ...f, text: 'あ'.repeat(YOUBOU_MAX) }, PAGES).text).toHaveLength(YOUBOU_MAX);
  });
  it('決まった種類・選び肢にあるページだけ', () => {
    expect(() => makeYoubou({ ...f, kind: 'spam' }, PAGES)).toThrow('「種類」を選んでください。');
    expect(() => makeYoubou({ ...f, page: 'どこか' }, PAGES)).toThrow('「どのページ」を選び直してください。');
  });
});

describe('要望を送る：どのページ', () => {
  it('決めない・勉強ホーム・見せている入口の順で、管理者だけの入口はほかの人に出さない', () => {
    const all = youbouPages(true).map((p) => p.value);
    const member = youbouPages(false).map((p) => p.value);
    expect(member.slice(0, 2)).toEqual([PAGE_ANY, '勉強ホーム']);
    expect(member).toContain('過去問セット');
    expect(member).not.toContain('受験の羅針盤');
    expect(all).toContain('受験の羅針盤');
  });
  it('名前を変えた入口は、変えた名前で見せて、元の名前で保存する', () => {
    const p = youbouPages(false, (x) => (x.title === '過去問セット' ? 'マイセット' : x.title)).find((x) => x.label === 'マイセット');
    expect(p?.value).toBe('過去問セット');
  });
  it('どのページの名前もルールの長さに収まり、重ならない', () => {
    for (const v of PAGES) expect(v.length).toBeLessThanOrEqual(PAGE_MAX);
    expect(new Set(PAGES).size).toBe(PAGES.length);
  });
});

describe('要望：画面・毎朝の道具・ルールが食い違わない', () => {
  it('置き場の名前と、ルールの項目', () => {
    expect(YOUBOU_COL).toBe('youbou');
    expect(block).toContain("hasOnly(['kind', 'page', 'text', 'at', 'st'])");
    expect(block).toContain("hasAll(['kind', 'page', 'text', 'at', 'st'])");
    expect(Object.keys({ ...makeYoubou({ kind: 'other', page: PAGE_ANY, text: 'a' }, PAGES), at: 0 }).sort()).toEqual(
      ['at', 'kind', 'page', 'st', 'text'],
    );
  });
  it('種類は3か所で同じ', () => {
    expect(block).toContain(`kind in [${YOUBOU_KINDS.map(([k]) => `'${k}'`).join(', ')}]`);
    expect(Object.entries(KINDS)).toEqual(YOUBOU_KINDS.map(([k, n]) => [k, n]));
  });
  it('長さの上限はルールと同じ、読むのはだれでも、送るのは利用者', () => {
    expect(block).toContain(`text.size() <= ${YOUBOU_MAX}`);
    expect(block).toContain(`page.size() <= ${PAGE_MAX}`);
    expect(block).toContain('allow read: if true;');
    expect(block).toContain('allow create: if isMember()');
    expect(block).toContain("request.resource.data.st == 'new'");
  });
});

describe('毎朝の確認（tools/youbou-lib.mjs）', () => {
  const rest = {
    documents: [
      {
        name: 'p/youbou/BBBBBBBBBBBBBBBBBBBB',
        fields: { kind: { stringValue: 'fix' }, page: { stringValue: '過去問セット' }, text: { stringValue: '押しても動かない\n2行目' }, at: { timestampValue: '2026-12-10T01:02:00Z' }, st: { stringValue: 'new' } },
      },
      {
        name: 'p/youbou/AAAAAAAAAAAAAAAAAAAA',
        fields: { kind: { stringValue: 'feature' }, page: { stringValue: PAGE_ANY }, text: { stringValue: '前のもの' }, at: { timestampValue: '2026-12-09T22:00:00Z' }, st: { stringValue: 'new' } },
      },
      {
        name: 'p/youbou/CCCCCCCCCCCCCCCCCCCC',
        fields: { kind: { stringValue: 'look' }, page: { stringValue: '勉強ホーム' }, text: { stringValue: '済み' }, at: { timestampValue: '2026-12-09T23:00:00Z' }, st: { stringValue: 'done' } },
      },
    ],
  };

  it('記録にある id と、済みのものは出さない（古い順）', () => {
    const md = '## 確認の記録\n\n| 日付 | id | 要望 | 決めたこと |\n|---|---|---|---|\n| 2026-12-10 | AAAAAAAAAAAAAAAAAAAA | 前のもの | 対応しない：… |\n';
    expect(logIds(md)).toEqual(['AAAAAAAAAAAAAAAAAAAA']);
    const items = fromRest(rest);
    expect(items.map((r: { id: string }) => r.id)).toEqual(['AAAAAAAAAAAAAAAAAAAA', 'CCCCCCCCCCCCCCCCCCCC', 'BBBBBBBBBBBBBBBBBBBB']);
    expect(pendingYoubou(items, logIds(md)).map((r: { id: string }) => r.id)).toEqual(['BBBBBBBBBBBBBBBBBBBB']);
  });
  it('時刻は日本時間、中身は字下げして全部出す', () => {
    expect(jst('2026-12-10T01:02:00Z')).toBe('2026-12-10 10:02');
    const out = formatYoubou(pendingYoubou(fromRest(rest), []));
    expect(out).toContain('まだ確かめていない要望 2件');
    expect(out).toContain('- [BBBBBBBBBBBBBBBBBBBB] 2026-12-10 10:02（日本時間）／動かない・おかしい／過去問セット');
    expect(out).toContain('    2行目');
    expect(formatYoubou([])).toBe('まだ確かめていない要望はありません。');
  });
  it('docs/YOUBOU.md の記録の id は正しい形で、重ならない', () => {
    const md = read('docs/YOUBOU.md');
    expect(md).toContain('## 確認の記録');
    const ids = logIds(md);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('要望を送る：暗記カードの「このカードは変」から来た書きかけ（2026-12-17）', () => {
  const j = (o: unknown) => JSON.stringify(o);
  it('選べるページなら、そのページと中身をそのまま入れる', () => {
    expect(readPrefill(j({ kind: 'fix', page: '英語 復習カード', text: 'カード：a1' }), PAGES)).toEqual({ kind: 'fix', page: '英語 復習カード', text: 'カード：a1' });
  });
  it('選べないページは「全体・決めない」にして、文の頭にページ名を書く', () => {
    expect(readPrefill(j({ kind: 'fix', page: '共通テスト 一問一答カード', text: 'x' }), youbouPages(false).map((p) => p.value))).toEqual({
      kind: 'fix',
      page: PAGE_ANY,
      text: '（共通テスト 一問一答カード）\nx',
    });
  });
  it('種類が分からなければ「動かない・おかしい」。長すぎる中身は上限で切る', () => {
    const p = readPrefill(j({ kind: '??', page: '英語 復習カード', text: 'あ'.repeat(YOUBOU_MAX + 50) }), PAGES);
    expect(p?.kind).toBe('fix');
    expect(p?.text.length).toBe(YOUBOU_MAX);
  });
  it('空・壊れた中身は開かない', () => {
    expect(readPrefill(null, PAGES)).toBeNull();
    expect(readPrefill('{', PAGES)).toBeNull();
    expect(readPrefill(j({ page: '英語 復習カード', text: '  ' }), PAGES)).toBeNull();
    expect(readPrefill(j([1, 2]), PAGES)).toBeNull();
  });
  it('どの暗記カードのページも、書きかけを入れて勉強ホームへ移る（ページ名は入口の名前と同じ）', () => {
    for (const [dir, title] of [
      ['wabun', '英語 復習カード'],
      ['kobun330', '古文・漢文 復習カード'],
      ['chiri', '地理 一問一答カード'],
      ['ichimon', '共通テスト 一問一答カード'],
    ]) {
      const html = read(dir + '/index.html');
      expect(html, dir).toContain('sessionStorage.setItem("youbou-prefill"');
      expect(html, dir).toContain('const BAD_PAGE = "' + title + '"');
      expect(PAGES, dir).toContain(title);
    }
  });
});
