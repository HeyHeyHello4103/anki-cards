import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 英熟語の定着済みを未学習に戻す（本人の希望・2026-12-28。docs/WABUN.md）。記録は書きかえず、別のキー（〜r1）で新しく始める
const page = readFileSync(new URL('../wabun/index.html', import.meta.url), 'utf8');
const pick = (re: RegExp) => {
  const m = re.exec(page);
  if (!m) throw new Error('ページの中に見つかりません: ' + re);
  return m[0];
};
const CODE = [
  pick(/const JUKU_SOLID_AT = \d+;/),
  pick(/const JUKU_RESTART = [^\n]*/),
  pick(/const JUKU_RESET_AT = [^\n]*\nfunction jukuReset\(k\)[^\n]*\nconst jukuKey = [^\n]*/),
  pick(/const sk = [^\n]*/),
  pick(/const isJukuKey = [^\n]*/),
].join('\n');

type Rec = { iv: number; first?: number; last?: number };
type Card = { id: string; _j?: boolean; _je?: boolean; _t?: boolean };
type Out = { sk: (c: Card) => string; isJukuKey: (k: string) => boolean; JUKU_RESET_AT: number; JUKU_SOLID_AT: number };
const setup = (SRS: Record<string, Rec>) =>
  new Function('SRS', 'czOn', CODE + '\nreturn { sk, isJukuKey, JUKU_RESET_AT, JUKU_SOLID_AT };')(SRS, () => false) as Out;

const { JUKU_RESET_AT: RESET, JUKU_SOLID_AT: SOLID } = setup({});
const DAY = 86400000;
const j = (id: string): Card => ({ id, _j: true });
const je = (id: string): Card => ({ id, _j: true, _je: true });   // 英訳表現（日→英）のデッキの写し

describe('英熟語の定着済みを未学習に戻す（JUKU_RESET_AT）', () => {
  it('時刻は 2026-12-28 15:27（日本時間）', () => {
    expect(new Date(RESET).toISOString()).toBe('2026-12-28T06:27:36.000Z');
  });

  it('定着済み（間隔7日以上）は別のキーで新しく始まり、前の記録はそのまま残る。学習中は変えない', () => {
    const SRS: Record<string, Rec> = {
      make_friends: { iv: 7, first: SOLID, last: SOLID },
      take_off: { iv: 30, first: SOLID - DAY, last: RESET - DAY },
      give_up: { iv: 3, first: SOLID, last: RESET - DAY },
    };
    const before = JSON.stringify(SRS);
    const { sk, isJukuKey } = setup(SRS);
    expect(sk(j('make_friends'))).toBe('make_friends~r1');
    expect(sk(j('take_off'))).toBe('take_off~r1');
    expect(SRS[sk(j('take_off'))]).toBeUndefined();   // 記録がない＝未学習
    expect(sk(j('give_up'))).toBe('give_up');
    expect(sk(j('never_seen'))).toBe('never_seen');
    expect(isJukuKey('make_friends~r1')).toBe(true);
    expect(JSON.stringify(SRS)).toBe(before);
  });

  it('英→日と日→英は別々に見る', () => {
    const SRS = { get_by: { iv: 1, first: SOLID, last: RESET - DAY }, 'get_by>je': { iv: 7, first: SOLID, last: SOLID } };
    expect(setup(SRS).sk(j('get_by'))).toBe('get_by');
    expect(setup(SRS).sk(je('get_by'))).toBe('get_by~r1>je');
    expect(setup({}).sk(je('get_by'))).toBe('get_by>je');
  });

  it('戻したあとに覚え直して定着済みになった記録は、もう戻さない', () => {
    const SRS = { get_by: { iv: 7, first: SOLID, last: SOLID }, 'get_by~r1': { iv: 7, first: RESET + DAY, last: RESET + DAY } };
    expect(setup(SRS).sk(j('get_by'))).toBe('get_by~r1');
  });

  it('その時刻より後に解いた記録、サイト版から始めた人の記録、和文英訳・英単語は変えない', () => {
    const SRS = {
      later: { iv: 30, first: SOLID, last: RESET + 1000 },
      other: { iv: 7, first: SOLID + 20 * DAY, last: SOLID + 20 * DAY },
      nofirst: { iv: 7, last: SOLID },
      'tp-1': { iv: 7, first: SOLID - DAY, last: SOLID },
      '鉄緑 1〜4 No.1': { iv: 21, first: SOLID - DAY, last: SOLID },
    };
    const { sk } = setup(SRS);
    expect(['later', 'other', 'nofirst'].map((id) => sk(j(id)))).toEqual(['later', 'other', 'nofirst']);
    expect(sk({ id: 'tp-1', _t: true })).toBe('tp-1');
    expect(sk({ id: '鉄緑 1〜4 No.1' })).toBe('鉄緑 1〜4 No.1');
  });
});
