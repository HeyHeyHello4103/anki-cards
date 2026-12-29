import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 暗記カードのページの「記録を取り込む」（2026-12-21、利用者の要望「記録を書き出すはできるけど取り込みができない」。docs/DESIGN.md）。
// 「記録を書き出す」で出た文字・ファイルを読み、カードごとに last が新しいほうを残す。4つのページで同じ処理にする
const PAGES = [
  { file: 'wabun/index.html', app: 'wabun-cards' },
  { file: 'chiri/index.html', app: 'chiri-cards' },
  { file: 'kobun330/index.html', app: 'kobun330-cards' },
  { file: 'ichimon/index.html', app: 'ichimon-cards' },
];
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BLOCK = /const REC_PAGES = [^\n]*\nfunction readRecs\(text, app\)\{[\s\S]*?\n\}\nfunction mergeRecs\(cards\)\{[\s\S]*?\n\}\nfunction setupRecIn\(app\)\{[\s\S]*?\n\}\n/;
const codeOf = (p: string) => {
  const m = BLOCK.exec(read(p));
  if (!m) throw new Error('取り込みの処理が見つかりません: ' + p);
  return m[0];
};

type Rec = { due: number; last?: number; [k: string]: unknown };
type El = {
  hidden: boolean;
  value: string;
  textContent: string;
  files: { text: () => Promise<string> }[] | null;
  clicked: number;
  onclick: (() => unknown) | null;
  onchange: (() => Promise<void>) | null;
  click: () => void;
  scrollIntoView: () => void;
};

/** ページの取り込みの処理を、画面と保存先の代わりの入れ物で動かす */
function load(app: string, opt: { srs?: Record<string, Rec>; connected?: boolean; pushFails?: boolean; full?: boolean } = {}) {
  const els: Record<string, El> = {};
  for (const id of ['recIn', 'recInBox', 'recInTx', 'recInGo', 'recInPick', 'recInFile', 'recInMsg']) {
    const e: El = {
      hidden: id === 'recInBox',
      value: '',
      textContent: '',
      files: null,
      clicked: 0,
      onclick: null,
      onchange: null,
      click: () => { e.clicked++; },
      scrollIntoView: () => {},
    };
    els[id] = e;
  }
  const SRS: Record<string, Rec> = { ...(opt.srs || {}) };
  const synced: Record<string, string> = {};
  for (const k in SRS) synced[k] = JSON.stringify(SRS[k]);   // 開いたときの記録はアカウントに入っている
  const st = { fixed: 0, pushed: 0, local: 0, today: 0, drew: 0 };
  const env = {
    document: { getElementById: (id: string) => els[id] },
    SRS,
    fixRecs: () => { st.fixed++; },
    keepLocal: () => { st.local++; return !opt.full; },
    todaySoon: () => { st.today++; },
    shardRefs: opt.connected === false ? null : [{}],
    writing: false,
    dirtyShards: () => new Set(Object.keys(SRS).filter((k) => synced[k] !== JSON.stringify(SRS[k]))),
    pushRemote: async () => {
      st.pushed++;
      if (!opt.pushFails) for (const k in SRS) synced[k] = JSON.stringify(SRS[k]);
    },
    refresh: () => { st.drew++; },
  };
  const f = new Function(...Object.keys(env), codeOf('kobun330/index.html') + '\nreturn { readRecs, mergeRecs, setupRecIn };')(
    ...Object.values(env),
  ) as {
    readRecs: (text: string, app: string) => { err?: string; page?: string; cards?: Record<string, Rec>; total?: number };
    mergeRecs: (cards: Record<string, Rec>) => number;
    setupRecIn: (app: string) => void;
  };
  f.setupRecIn(app);
  const paste = async (text: string) => {
    els.recInTx.value = text;
    await els.recInGo.onclick!();
  };
  const pick = async (text: string) => {
    els.recInFile.files = [{ text: async () => text }];
    els.recInFile.value = 'C:\\fakepath\\x.json';
    await els.recInFile.onchange!();
  };
  return { ...f, els, SRS, st, paste, pick, msg: () => els.recInMsg.textContent };
}

const T = 1797600000000;   // 2026-12-18 ごろ
const rec = (last: number, due = last + 3 * 86400000): Rec => ({ due, last, iv: 3, reps: 2, ef: 2.5, g: 2, lapses: 0, first: last - 86400000 });
const exported = (app: string, cards: Record<string, unknown>) => JSON.stringify({ app, v: 1, exported: T, cards });

describe('記録を取り込む：4つのページで同じ', () => {
  it('取り込みの処理（readRecs・mergeRecs・setupRecIn）は4つのページで同じ文字', () => {
    expect(new Set(PAGES.map((p) => codeOf(p.file))).size).toBe(1);
  });

  it.each(PAGES)('$file：書き出しの名前（app）で取り込む', ({ file, app }) => {
    const s = read(file);
    expect(s).toContain('const expText = () => JSON.stringify({app: "' + app + '"');
    expect(s).toContain('\nsetupRecIn("' + app + '");\n');
    expect(s.match(/setupRecIn\("/g)).toHaveLength(1);
  });

  it.each(PAGES)('$file：「記録を書き出す」の横に「記録を取り込む」、書き出しの欄の下に取り込みの欄', ({ file, app }) => {
    const s = read(file);
    expect(s).toContain(
      '<p class="note"><button type="button" class="expbtn" id="exp">記録を書き出す</button> <button type="button" class="expbtn" id="recIn">記録を取り込む</button></p>',
    );
    const exp = s.indexOf('<div class="exp" id="expBox" hidden>');
    const box = s.indexOf('<div class="exp" id="recInBox" hidden>');
    expect(exp).toBeGreaterThan(0);
    expect(box).toBeGreaterThan(exp);
    const html = s.slice(box, s.indexOf('</div>', box));
    for (const id of ['recInTx', 'recInGo', 'recInPick', 'recInFile', 'recInMsg']) expect(html).toContain('id="' + id + '"');
    expect(html).toContain('<textarea id="recInTx"');
    expect(html).toContain('<input type="file" id="recInFile"');
    expect(html).toContain('placeholder="{&quot;app&quot;:&quot;' + app + '&quot;, …}"');
  });

  it.each(PAGES)('$file：書き出した文字をそのまま読める（書き出し→取り込み）', ({ file, app }) => {
    const line = /const expText = \(\) => [^\n]*/.exec(read(file))![0];
    const SRS = { a: rec(T), 'a~s0': rec(T - 5), b: { ...rec(T - 9), fx: 1, lv: 1 } };
    const text = new Function('SRS', line + '\nreturn expText();')(SRS) as string;
    const got = load(app).readRecs(text, app);
    expect(got.err).toBeUndefined();
    expect(got.total).toBe(3);
    expect(got.cards).toEqual(SRS);
  });
});

describe('readRecs（書き出した記録を読む）', () => {
  const { readRecs } = load('kobun330-cards');

  it('前後の空白・BOM があっても読む', () => {
    const got = readRecs('\uFEFF  \n' + exported('kobun330-cards', { a: rec(T) }) + '\n ', 'kobun330-cards');
    expect(got.total).toBe(1);
  });

  it('途中までしかコピーできていない・ほかの文字は「書き出した記録ではない」', () => {
    const full = exported('kobun330-cards', { a: rec(T), b: rec(T) });
    expect(readRecs(full.slice(0, full.length - 20), 'kobun330-cards').err).toBe('format');
    expect(readRecs('こんにちは', 'kobun330-cards').err).toBe('format');
    expect(readRecs('[1,2]', 'kobun330-cards').err).toBe('format');
    expect(readRecs(JSON.stringify({ app: 'kobun330-cards', cards: [] }), 'kobun330-cards').err).toBe('format');
    expect(readRecs(JSON.stringify({ app: 'kobun330-cards' }), 'kobun330-cards').err).toBe('format');
    expect(readRecs(JSON.stringify({ cards: { a: rec(T) } }), 'kobun330-cards').err).toBe('format');
  });

  it('ほかのページの記録は、どのページの記録かを返す', () => {
    expect(readRecs(exported('chiri-cards', { a: rec(T) }), 'kobun330-cards')).toEqual({ err: 'page', page: '地理' });
    expect(readRecs(exported('wabun-cards', { a: rec(T) }), 'kobun330-cards')).toEqual({ err: 'page', page: '和文英訳・英熟語・英単語' });
    expect(readRecs(exported('kobun330-cards', { a: rec(T) }), 'ichimon-cards')).toEqual({ err: 'page', page: '古文・漢文' });
    expect(readRecs(exported('toString', { a: rec(T) }), 'kobun330-cards').err).toBe('format');
  });

  it('形の違う記録（due がない・数でないなど）と __proto__ は読まない', () => {
    const text =
      '{"app":"kobun330-cards","cards":{"ok":' + JSON.stringify(rec(T)) +
      ',"nodue":{"last":1},"strdue":{"due":"1"},"strlast":{"due":1,"last":"x"},"nul":null,"arr":[1],"num":3,"__proto__":{"due":1,"last":1}}}';
    const got = readRecs(text, 'kobun330-cards');
    expect(got.total).toBe(1);
    expect(Object.keys(got.cards!)).toEqual(['ok']);
    expect(Object.getPrototypeOf(got.cards)).toBe(Object.prototype);
  });

  it('last のない記録も読む（古い形）', () => {
    expect(readRecs(exported('kobun330-cards', { a: { due: T } }), 'kobun330-cards').total).toBe(1);
  });
});

describe('記録を取り込む（画面の動き）', () => {
  it('ボタンで取り込みの欄を開け閉めする', () => {
    const p = load('kobun330-cards');
    expect(p.els.recInBox.hidden).toBe(true);
    p.els.recIn.onclick!();
    expect(p.els.recInBox.hidden).toBe(false);
    p.els.recIn.onclick!();
    expect(p.els.recInBox.hidden).toBe(true);
  });

  it('貼り付けた記録を、カードごとに新しいほうを残して取り込み、アカウントに保存する', async () => {
    const p = load('kobun330-cards', { srs: { a: rec(T), b: rec(T), c: rec(T) } });
    await p.paste(exported('kobun330-cards', { a: rec(T + 1000), b: rec(T - 1000), c: rec(T), d: rec(T - 5000) }));
    expect(p.SRS.a.last).toBe(T + 1000);   // 控えのほうが新しい
    expect(p.SRS.b.last).toBe(T);          // 今のほうが新しい
    expect(p.SRS.c.last).toBe(T);          // 同じ
    expect(p.SRS.d.last).toBe(T - 5000);   // 今はない
    expect(p.msg()).toBe('4件の記録を読み、2件を取り込みました');
    expect(p.st.fixed).toBe(1);
    expect(p.st.local).toBe(1);
    expect(p.st.today).toBe(1);
    expect(p.st.pushed).toBe(1);
    expect(p.st.drew).toBe(1);
    expect(p.els.recInTx.value).toBe('');
  });

  it('何度取り込んでも、今の記録は消えない（2回目は何も変えない）', async () => {
    const p = load('kobun330-cards', { srs: { a: rec(T) } });
    const text = exported('kobun330-cards', { a: rec(T - 1), b: rec(T - 2) });
    await p.paste(text);
    expect(p.msg()).toBe('2件の記録を読み、1件を取り込みました');
    await p.paste(text);
    expect(p.msg()).toBe('2件の記録を読み、今の記録のほうが新しいので、変えたところはありません');
    expect(p.SRS.a.last).toBe(T);
    expect(p.st.fixed).toBe(1);
    expect(p.st.pushed).toBe(1);
  });

  it('保存したファイルを選んでも取り込める', async () => {
    const p = load('chiri-cards');
    p.els.recInPick.onclick!();
    expect(p.els.recInFile.clicked).toBe(1);
    await p.pick(exported('chiri-cards', { a: rec(T), b: rec(T) }));
    expect(p.msg()).toBe('2件の記録を読み、2件を取り込みました');
    expect(Object.keys(p.SRS)).toEqual(['a', 'b']);
    expect(p.els.recInFile.value).toBe('');
  });

  it('ほかのページの記録・こわれた文字・空欄は取り込まず、理由を出す', async () => {
    const p = load('kobun330-cards', { srs: { a: rec(T) } });
    await p.paste(exported('wabun-cards', { b: rec(T) }));
    expect(p.msg()).toBe('これは和文英訳・英熟語・英単語の記録です。和文英訳・英熟語・英単語のページで取り込んでください');
    await p.paste('{"app":"kobun330-cards","cards":{"b":{"due":1');
    expect(p.msg()).toBe('書き出した記録ではありません。「記録を書き出す」で出た文字を、最初から最後まですべてコピーできているか確かめてください');
    await p.paste('   ');
    expect(p.msg()).toBe('書き出した記録の文字を貼り付けるか、「ファイルを選ぶ」で保存したファイルを選んでください');
    await p.paste(exported('kobun330-cards', {}));
    expect(p.msg()).toBe('この控えには、まだ記録が1件も入っていません');
    expect(Object.keys(p.SRS)).toEqual(['a']);
    expect(p.st.pushed).toBe(0);
  });

  it('アカウントにつながる前は、この端末に取り込んで、つながったときに保存する', async () => {
    const p = load('ichimon-cards', { connected: false });
    await p.paste(exported('ichimon-cards', { a: rec(T) }));
    expect(p.msg()).toBe('1件の記録を読み、1件を取り込みました。アカウントには、つながったときに保存します');
    expect(p.st.local).toBe(1);
    expect(p.st.pushed).toBe(0);
  });

  it('アカウントへの保存に失敗したら、そう伝える（端末には残り、次に開いたときに保存する）', async () => {
    const p = load('wabun-cards', { pushFails: true });
    await p.paste(exported('wabun-cards', { a: rec(T) }));
    expect(p.st.pushed).toBe(2);
    expect(p.msg()).toBe('1件の記録を読み、1件を取り込みました。アカウントにはまだ保存できていません。つながったら自動で送ります');
    expect(p.SRS.a.last).toBe(T);
  });

  it('この端末に書けず、アカウントにもつながっていないときは、まだ保存できていないと伝える', async () => {
    const p = load('kobun330-cards', { full: true, connected: false });
    await p.paste(exported('kobun330-cards', { a: rec(T) }));
    expect(p.msg()).toBe('1件の記録を読み、1件を取り込みました。この端末の保存がいっぱいで、まだ保存できていません。ページを閉じずに、電波のよい所でお待ちください');
    const ok = load('kobun330-cards', { full: true });   // アカウントに保存できていれば、知らせは上の欄（showSync）だけ
    await ok.paste(exported('kobun330-cards', { a: rec(T) }));
    expect(ok.msg()).toBe('1件の記録を読み、1件を取り込みました');
  });
});
