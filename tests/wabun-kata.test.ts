// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { at, closeCards, rec } from './cards/harness';
import { runPage } from './cards/page';

// 自由英作文の「型」44枚（共通部分11・説明33）を入れ、前のブロックのカードは出さない（本人の希望・2026-12-30。docs/WABUN.md）。型⑪の4枚は隠している（2026-12-31）
type Kata = { t: string; h: string; words?: string; ex?: string; exj?: string; rei?: string[]; n?: string };
type Card = { id: string; sec?: string; jp: string; model: string; cz?: string; kata?: Kata };
type Fns = { kataCards: () => Card[]; wabunFace: (c: Card) => { where: unknown[]; front: string; ask?: string; ans: string[] }; blank: (s: string) => string };
afterAll(closeCards);

const NO = [...'①②③④⑤⑥⑦⑧⑨⑩⑪'].map((n) => '型' + n);
const IDS = [...NO, ...NO.flatMap((n) => ['A', 'B', 'C'].map((k) => n + k))];
const HIDE = ['型⑪', '型⑪A', '型⑪B', '型⑪C'], SHOWN = IDS.filter((id) => !HIDE.includes(id));   // 型⑪は隠している（本人の希望・2026-12-31）
const card = (id: string, sec: string): Card => ({ id, sec, jp: '和文', model: 'English ' + id });
const OLD = [card('①時間 理由A', 'ブロック'), card('お題 1', 'ブロック')], KEEP = [card('つなぎ 1', 'つなぎ'), card('表現 1', '表現')];
const open = (srs = {}) => runPage<Fns>('wabun', { names: ['kataCards', 'wabunFace', 'blank'], srs, data: {
  decks: [{ key: 'block2a', name: '自由英作文', cards: [...OLD, ...KEEP] }, { key: 'tetsu', name: '鉄緑', cards: [card('鉄緑 1', 'ブロック')] }] as never,
  cz: { [OLD[0].id]: '{English}' } as never,
} });

describe('自由英作文の型のカード（KATA）', () => {
  it('型⑪を除く40枚が、共通部分→説明の順に入り、前のブロックは出なくなる。ほかの区分・ほかのデッキ・学習記録はそのまま', async () => {
    const srs = { [OLD[0].id]: rec({ due: at(12, 30, 4) }), [OLD[1].id + '~cz']: rec({ due: at(12, 30, 4) }), '型⑪': rec({ due: at(12, 30, 4) }) };
    const page = await open(srs);
    expect(page.decks.cardsOf('block2a').map((c) => c.id)).toEqual([...SHOWN, ...KEEP.map((c) => c.id)]);
    expect(SHOWN).toHaveLength(40);
    expect(page.fns.kataCards().map((c) => c.id)).toEqual(IDS);   // 隠した4枚も中身は残っている
    expect(page.decks.cardsOf('tetsu').map((c) => c.id)).toEqual(['鉄緑 1']);
    expect(page.SRS).toEqual(srs);
    closeCards();
  });

  it('穴埋めと全文が同じ文で、空所が2つ以上ある。説明には例（覚える後半は { }）があり、共通部分には〔　〕に入る語がある', async () => {
    const { fns } = await open();
    for (const c of fns.kataCards()) {
      expect(c.cz?.replace(/[{}]/g, ''), c.id).toBe(c.model);
      expect(c.model, c.id).not.toMatch(/[{}]|\s{2}/);
      expect((c.cz?.match(/\{[^{}]+\}/g) ?? []).length, c.id).toBeGreaterThan(1);
      expect(fns.blank(c.cz ?? ''), c.id).toContain('_');
      if (c.sec === '型の説明') {
        // 例は「前半（【　】は見本）＋覚える後半（{ }）」の形。例の型⑪A だけは「〜すること」が主語
        expect(c.kata?.ex, c.id).toMatch(c.id === '型⑪A' ? /^For example, 【[^】]+】 \{[^{}]+\.\}$/ : /^For example, (when|after) [^{}【】]*【[^】]+】, \{[^{}]+\.\}$/);
        expect(c.kata?.exj, c.id).toMatch(/[^。]$/);
        expect(c.kata?.rei?.slice(1).every((x) => /→|⇔/.test(x)), c.id).toBe(true);
        expect(c.kata?.rei?.filter(Boolean), c.id).toHaveLength(3);
      } else expect(c.kata?.words, c.id).toBeTruthy();
    }
    closeCards();
  });

  it('型⑧の理由の文は、つなぎと同じ言葉をくり返さない（2026-12-31）', async () => {
    const { fns } = await open();
    const c8 = fns.kataCards().find((c) => c.id === '型⑧') as Card;
    expect(c8.model).toBe('【　】 helps us understand how 〔others〕 feel. When we know their feelings, we can see what they need from us.');
    expect(c8.jp).toContain('相手の気持ちが分かると');
    closeCards();
  });

  it('型⑤のつなぎは「周りを良い人で囲む」形で、型①Aの注は例の向きに合わせると書く（2026-12-31）', async () => {
    const { fns } = await open();
    const cards = fns.kataCards();
    const c5 = cards.find((c) => c.id === '型⑤') as Card;
    expect(c5.model).toBe('【　】 surrounds us with better (worse) 〔people〕. The 〔people〕 around us shape who we are.');
    expect(c5.jp).toContain('囲む');
    expect(cards.map((c) => c.model).join(' ')).not.toContain('changes the 〔people〕');
    expect((cards.find((c) => c.id === '型⑤C') as Card).model).toContain('changes how we act around others');
    expect((cards.find((c) => c.id === '型①A') as Card).kata?.n).toContain('例の向きに合わせる');
    closeCards();
  });

  it('表に型の名前と見出し、裏に例（覚える後半に色）・経験・注意を出す。型でないカードの面は前と同じ', async () => {
    const { fns } = await open();
    const f = fns.wabunFace(fns.kataCards().find((c) => c.id === '型②B') as Card);
    expect(f.where.filter(Boolean)).toEqual(['型②B', '失うと戻りにくいもの']);
    expect(f.front).toContain('手遅れになる前に守る');
    expect(f.front).not.toContain('For example');
    expect(f.ans).toHaveLength(4);
    expect(f.ans[1]).toContain('【cleaned the river near our school】, <em>we were able to protect 【the fish there】.</em>');
    expect(f.ans[1]).toContain('後半：【そこの魚】を守れた');
    expect(f.front).not.toContain('地域の祭り');
    expect(f.ans[2]).toContain('例に入れる経験');
    expect(f.ans[2]).toContain('クラスで地域の祭りを手伝った → 町の伝統を守れた');
    expect(f.ans.join('')).toContain('protects を使う');
    const a = fns.wabunFace(fns.kataCards().find((c) => c.id === '型①A') as Card);
    expect(a.ans[3]).toContain('入れ替える<br>〔energy〕');
    const plain = fns.wabunFace(KEEP[0]);
    expect(plain.where.filter(Boolean)).toEqual(['つなぎ 1']);
    expect(plain.front).toBe('<p class="fcjp">和文</p>');
    expect(plain.ans).toHaveLength(1);
  });
});
