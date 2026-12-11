import { describe, expect, it } from 'vitest';
import { GROUPS, PAGES, portalGroups } from '../src/pages/Portal';

// 勉強ホームの入口を内容ごとに分ける（問題演習・暗記カード・解説・資料）
describe('勉強ホームの入口の分け方', () => {
  it('どの入口もどれかの分け方に入っている', () => {
    for (const p of PAGES) expect(GROUPS).toContain(p.group);
  });
  it('問題演習・暗記カード・リスニングの順に並ぶ', () => {
    expect(portalGroups(false).map((g) => g.group)).toEqual(['問題演習', '暗記カード', 'リスニング']);
  });
  it('管理者だけの入口は、管理者のときだけ出す（入口のない分け方は出さない）', () => {
    expect(portalGroups(true).map((g) => g.group)).toEqual(['問題演習', '暗記カード', 'リスニング', '解説・資料']);
    expect(portalGroups(false).flatMap((g) => g.pages).some((p) => p.admin)).toBe(false);
  });
  it('入口の数は変わらない', () => {
    expect(portalGroups(true).flatMap((g) => g.pages)).toHaveLength(PAGES.length);
  });
});

describe('勉強ホーム：横にスライドする列', () => {
  it('暗記カードは横にスライドして見る（ほかの分け方は今までどおり）', async () => {
    const { SLIDE_GROUPS } = await import('../src/pages/Portal');
    expect([...SLIDE_GROUPS]).toEqual(['問題演習', '暗記カード', 'リスニング']);
  });
});

describe('勉強ホーム：暗記カードの並び', () => {
  it('和文英訳 → 古文単語330 → 地理 → まちがいカード の順で、利用者みんなに出す', () => {
    const g = portalGroups(false).find((x) => x.group === '暗記カード');
    expect(g?.pages.map((p) => p.href)).toEqual(['./wabun/', './kobun330/', './chiri/', '#/machigai']);
  });
});

describe('勉強ホーム：リスニング', () => {
  it('プレーヤー（サイトの listen/）の入口だけがあり、管理者にだけ出す', () => {
    const g = portalGroups(true).find((x) => x.group === 'リスニング');
    expect(g?.pages.map((p) => [p.title, p.href, !!p.admin, !!p.external])).toEqual([['東大リスニング', './listen/', false, false]]);
    expect(portalGroups(false).find((x) => x.group === 'リスニング')?.pages.map((p) => p.title)).toEqual(['東大リスニング']);
  });
});
