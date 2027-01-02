// @vitest-environment jsdom
import { afterAll, describe, expect, it } from 'vitest';
import { at, closeCards, rec } from './cards/harness';
import { runPage } from './cards/page';

// 自由英作文の「型」44枚（共通部分11・説明33）を入れ、前のブロックのカードは出さない（本人の希望・2026-12-30。docs/WABUN.md）。型⑪の4枚は隠している（2026-12-31）
type Kata = { t: string; h: string; words?: string; ex?: string; exj?: string; rei?: string[]; n?: string };
type Card = { id: string; sec?: string; jp: string; model: string; cz?: string; kata?: Kata };
type Fns = { kataCards: () => Card[]; shimeCards: () => Card[]; kataMore: (k?: Kata) => [string, string, string?][]; kataListHTML: (c: Card) => string; row: (lab: string, html: string, kind?: string) => string; wabunFace: (c: Card) => { where: unknown[]; front: string; ask?: string; ans: string[] }; blank: (s: string) => string };
afterAll(closeCards);

const NO = [...'①②③④⑤⑥⑦⑧⑨⑩⑪'].map((n) => '型' + n);
const IDS = [...NO, ...NO.flatMap((n) => ['A', 'B', 'C'].map((k) => n + k))];
const HIDE = ['型⑪', '型⑪A', '型⑪B', '型⑪C'], SHOWN = IDS.filter((id) => !HIDE.includes(id));   // 型⑪は隠している（本人の希望・2026-12-31）
const card = (id: string, sec: string): Card => ({ id, sec, jp: '和文', model: 'English ' + id });
const OLD = [card('①時間 理由A', 'ブロック'), card('お題 1', 'ブロック')], KEEP = [card('つなぎ 1', 'つなぎ'), card('表現 1', '表現')];
const SHIME = [1, 2, 3, 4, 5, 6, 7].map((n) => '締めの型 ' + n);   // 締めの型（2027-01-01）。型のすぐ後ろに入る
// 整理で隠したカード（2027-01-01）と、残したカード
const GONE = [card('書き出しとつなぎ 1', 'つなぎ'), card('具体例 2', 'つなぎ'), card('締め 1', 'つなぎ'), card('フレーズ どこでも 4', '表現'),
  card('主張 3', 'つなぎ'), card('譲歩 2', 'つなぎ'), card('理由・効果 1', 'つなぎ'), card('文をつなぐ 4', 'つなぎ')];   // 下の行は、つなぎの部品11枚のうちの4枚（同じ日に隠した）
const STAY = [card('フレーズ どこでも 8', '表現'), card('フレーズ ④関係 4', '表現')];
const open = (srs = {}, more: Card[] = []) => runPage<Fns>('wabun', { names: ['kataCards', 'shimeCards', 'kataMore', 'kataListHTML', 'row', 'wabunFace', 'blank'], srs, data: {
  decks: [{ key: 'block2a', name: '自由英作文', cards: [...OLD, ...KEEP, ...more] }, { key: 'tetsu', name: '鉄緑', cards: [card('鉄緑 1', 'ブロック')] }] as never,
  cz: { [OLD[0].id]: '{English}' } as never,
} });

describe('自由英作文の型のカード（KATA）', () => {
  it('型⑪を除く40枚が、共通部分→説明の順に入り、前のブロックは出なくなる。ほかの区分・ほかのデッキ・学習記録はそのまま', async () => {
    const srs = { [OLD[0].id]: rec({ due: at(12, 30, 4) }), [OLD[1].id + '~cz']: rec({ due: at(12, 30, 4) }), '型⑪': rec({ due: at(12, 30, 4) }) };
    const page = await open(srs);
    expect(page.decks.cardsOf('block2a').map((c) => c.id)).toEqual([...SHOWN, ...SHIME, ...KEEP.map((c) => c.id)]);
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
        expect(c.kata?.ex, c.id).toMatch(c.id === '型⑪A' ? /^For example, 【[^】]+】 \{[^{}]+\.\}$/ : /^For example, (when|after) (?:[^{}【】]*【[^】]+】)+[^{}【】]*, \{[^{}]+\.\}$/);   // 前半の【　】は2つのこともある（型①B：やめたこと＋始めたこと）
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

  it('例の見本4か所は、説明文と合う形にしてある（2027-01-01。②B は続けた行動、③B は場所が分かる、④B は誰が読んでも分かる、⑦A は新しいこと）', async () => {
    const { fns } = await open();
    const ex = (id: string) => (fns.kataCards().find((c) => c.id === id) as Card).kata?.ex;
    expect(ex('型②B')).toBe('For example, after our class started 【cleaning the river near our school every month】, {we were able to protect 【the fish there】.}');
    expect(ex('型③B')).toBe('For example, when I 【visited the Peace Museum in Hiroshima on a school trip】, {I saw things that I still remember clearly.}');
    expect(ex('型④B')).toBe('For example, when I 【talked with a student from abroad at an exchange event】, {I noticed for the first time 【how quiet trains in Japan are】.}');
    expect(ex('型⑦A')).toBe('For example, when I 【walked around a quiet park】, {I felt calm and ready to try 【a new sport】.}');
    closeCards();
  });

  it('つなぎ・表現の整理（2027-01-01）：隠したカードは出ず、残したカードと学習記録はそのまま。締めの型7枚が「つなぎ」に入る', async () => {
    const srs = { [GONE[0].id]: rec({ due: at(12, 30, 4) }) };
    const page = await open(srs, [...GONE, ...STAY]);
    const ids = page.decks.cardsOf('block2a').map((c) => c.id);
    expect(ids).toEqual([...SHOWN, ...SHIME, ...KEEP.map((c) => c.id), ...STAY.map((c) => c.id)]);
    GONE.forEach((c) => expect(ids, c.id).not.toContain(c.id));
    expect(page.SRS).toEqual(srs);
    const shime = page.fns.shimeCards();
    expect(shime.map((c) => c.id)).toEqual(SHIME);
    for (const c of shime) {
      expect(c.sec).toBe('つなぎ');
      expect(c.cz?.replace(/[{}]/g, ''), c.id).toBe(c.model);
      expect(c.model, c.id).toMatch(/^[A-Z][^{}]*\.$/);
      expect(page.fns.blank(c.cz ?? ''), c.id).toContain('_');
    }
    expect(shime[0].model).toBe('As 【our lives become busier】, such 【free time】 will become more important.');
    expect(shime[1].model).toBe('Therefore, 【we should keep school libraries】 even if 【they cost a lot】.');   // 文頭は So ではなく Therefore,（so は文と文をつなぐ語なので。2027-01-01）
    expect(shime[6].model).toBe('Being 【brave】 is not about 【having no fear】 but about 【trying anyway】.');   // 定義の題（否定は締めで1回だけ）
    expect(shime[6].jp).toContain('1文目は素の定義');
    expect(shime[6].jp).not.toContain('anyone can be');   // 逃げ道は入れない（お題に戻れないため。本人の指摘）
    const f = page.fns.wabunFace(shime[0]);
    expect(f.where.filter(Boolean)).toEqual(['締めの型 1']);
    expect(f.front).toContain('締め①将来へ');
    expect(f.ans).toHaveLength(1);
    closeCards();
  });

  it('一覧にも、裏と同じ項目（語・例・例に入れる経験・注意）が同じデータから出る（2027-01-01）', async () => {
    const { fns } = await open();
    for (const c of fns.kataCards()) {
      const more = fns.kataMore(c.kata);
      // 裏は、英文の行の後ろに kataMore の行がそのまま並ぶ
      expect(fns.wabunFace(c).ans.slice(1), c.id).toEqual(more.map(([lab, html, kind]) => fns.row(lab, html, kind)));
      const list = fns.kataListHTML(c);
      for (const [, html] of more) expect(list, c.id).toContain(html);   // 一覧も同じ中身
      expect(more.length, c.id).toBeGreaterThan(0);
    }
    const b = fns.kataCards().find((c) => c.id === '型②B') as Card;
    const list = fns.kataListHTML(b);
    expect(list).toContain('<span class="lk">例</span>');
    expect(list).toContain('<em>we were able to protect 【the fish there】.</em>');
    expect(list).toContain('クラスや町で続けた小さな行動');
    expect(list).toContain('<span class="lk">注意</span>');
    expect(fns.kataListHTML(fns.kataCards().find((c) => c.id === '型②') as Card)).toContain('〔　〕に入る語');
    expect(fns.kataMore(undefined)).toEqual([]);
    expect(fns.kataListHTML(KEEP[0])).toBe('');   // 型でないカードには足さない
    closeCards();
  });

  it('例は説明文と同じ形で、前半にお題のものが入る（2027-01-02。型①は説明文の形をそのまま使う、型②A・C と型⑦B は原因を入れる）', async () => {
    const { fns } = await open();
    const card = (id: string) => fns.kataCards().find((x) => x.id === id) as Card;
    expect(card('型①A').kata?.ex).toBe('For example, after I started spending less time on 【playing games】, {I had more time to 【read】.}');
    expect(card('型①B').kata?.ex).toBe('For example, after I started spending more time on 【practicing the piano】 instead of 【playing games】, {I was able to 【play】 much better than before.}');
    expect(card('型①C').kata?.ex).toBe('For example, when I 【worked part-time every evening】 and used up all my time, {I could not relax and enjoy 【dinner with my family】.}');
    for (const id of ['型①A', '型①B', '型①C']) expect(fns.wabunFace(card(id)).ans.join(''), id).toContain('例は説明文と同じ形');   // 説明文の形をそのまま例にする（本人の案）
    expect(fns.wabunFace(card('型①B')).ans.join('')).toContain('reminds us that the');
    expect(card('型②A').kata?.ex).toContain('【caught a bad cold after staying up late every night】');
    expect(card('型②C').kata?.ex).toContain('【could not see my family for a month because of club activities】');
    expect(card('型⑦B').kata?.ex).toContain('【came home smiling after club practice】');
    for (const id of ['型②A', '型②C', '型⑦B']) expect(fns.wabunFace(card(id)).ans.join(''), id).toContain('お題のものを入れる');
    expect(fns.kataListHTML(card('型①A'))).toContain('spending less time on 【playing games】');
    // 覚える後半は1枚も変えていない
    expect(card('型②A').kata?.ex).toMatch(/\{I realized how important 【my health】 was\.\}$/);
    expect(card('型⑧A').kata?.ex).toMatch(/\{we became closer than before\.\}$/);
    closeCards();
  });

  it('表に型の名前と見出し、裏に例（覚える後半に色）・経験・注意を出す。型でないカードの面は前と同じ', async () => {
    const { fns } = await open();
    const f = fns.wabunFace(fns.kataCards().find((c) => c.id === '型②B') as Card);
    expect(f.where.filter(Boolean)).toEqual(['型②B', '失うと戻りにくいもの']);
    expect(f.front).toContain('手遅れになる前に守る');
    expect(f.front).not.toContain('For example');
    expect(f.ans).toHaveLength(4);
    expect(f.ans[1]).toContain('after our class started 【cleaning the river near our school every month】, <em>we were able to protect 【the fish there】.</em>');
    expect(f.ans[1]).toContain('後半：【そこの魚】を守れた');
    expect(f.front).not.toContain('地域の祭り');
    expect(f.ans[2]).toContain('例に入れる経験');
    expect(f.ans[2]).toContain('クラスで毎年、地域の祭りを手伝うようにした → 町の伝統を守れた');
    expect(f.ans.join('')).toContain('protects を使う');
    expect(f.ans.join('')).toContain('after our class started 〜ing');
    const a = fns.wabunFace(fns.kataCards().find((c) => c.id === '型①A') as Card);
    expect(a.ans[3]).toContain('入れ替える<br>〔energy〕');
    const plain = fns.wabunFace(KEEP[0]);
    expect(plain.where.filter(Boolean)).toEqual(['つなぎ 1']);
    expect(plain.front).toBe('<p class="fcjp">和文</p>');
    expect(plain.ans).toHaveLength(1);
  });
});
