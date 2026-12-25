import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error 道具（tools/）は JavaScript のまま。型はここでは使わない
import { AUDIO_NAME, check } from '../tools/listen-data.mjs';
import { changed, fromDocs, isRecordKey, LS_KEYS, merge, toDocs } from '../src/listen/sync';

// 東大リスニング（listen/。docs/LISTEN.md）
const page = fs.readFileSync(new URL('../listen/index.html', import.meta.url), 'utf8');
const app = page.split('<script type="text/x-listen" id="app">')[1]?.split('</script>')[0] ?? '';

describe('東大リスニング：ページ', () => {
  it('本体は鍵の用意ができてから動く（type="text/x-listen"）', () => {
    expect(app.length).toBeGreaterThan(1000);
    expect(page).toContain('src="/src/listen/bridge.ts"');
  });
  it('本体は JavaScript として読める', () => {
    expect(() => new Function(app)).not.toThrow();
  });
  it('設問・放送文・音声は平文のファイルから読まない（bridge.ts の LISTEN から受け取る）', () => {
    expect(app).not.toMatch(/(^|[^.\w])fetch\(/);
    expect(app).not.toMatch(/au\.src=url\(/);
    expect(app).toContain("LISTEN.json('q')");
    expect(app).toContain("LISTEN.json('s')");
    expect(app).toContain('LISTEN.audio(url(t))');
  });
  it('記録のキーはアーティファクト版と同じ', () => {
    expect(app).toContain(`KEY='${LS_KEYS.state}'`);
    expect(app).toContain(`AKEY='${LS_KEYS.ink}'`);
    expect(app).toContain(`MSKEY='${LS_KEYS.marks}'`);
  });
  it('案内の欄と、勉強ホームへ戻るリンクがある', () => {
    expect(page).toContain('id="sync"');
    expect(page).toContain('<a class="home" href="../">');
  });
  it('年度の一覧と、プレーヤーの「← 一覧」がある（# の名前は要素の id と重ならない）', () => {
    expect(page).toContain('id="lGrid"');
    expect(page).toContain('id="toList"');
    expect(page).not.toMatch(/\bid="list"/);
  });
});

describe('東大リスニング：設問がない回（2001〜2006年度）', () => {
  it('解答とスクリプトは、ボタンを押すまで出さない', () => {
    expect(page).toMatch(/<button class="ghost" id="ansBtn"[^>]* hidden>解答とスクリプトを見る<\/button>/);
    expect(app).toContain('if(q.ans){none(');
  });
  it('回を替えると、開いていたスクリプトの欄を閉じる', () => {
    expect(app).toContain('function renderMS(list,key,src){scrClose();');
  });
});

describe('東大リスニング：採点', () => {
  it('正解を直したら、前に採点した点数も今の正解で数え直す（採点していない回・記述の表記ゆれも）', () => {
    const line = (s: string) => app.split('\n').find((l) => l.startsWith(s)) ?? '';
    const src = ['const norm=', 'const isOk=', 'const reMark='].map(line).join('\n');
    const MS: Record<string, Record<string, unknown>> = {
      '2015-3B': { 11: 'a', 12: 'a', _g: 1, _s: '1 / 2' },
      '2012-3A': { '1a': 'Weight ', _g: 1, _s: '1 / 1' },
      '2021-3A': { 6: 'b' },
      '2030-3A': { 6: 'b', _g: 1, _s: '1 / 5' },
    };
    const QD = {
      '2015-3B': { ms: [['11', ['a', 'b']], ['12', ['a', 'b']]], key: ['a', 'a'] },
      '2012-3A': { ms: [['1a', null]], key: ['weight'] },
      '2021-3A': { ms: [['6', ['a', 'b']]], key: ['b'] },
    };
    let saved = 0;
    const run = new Function('MS', 'QD', 'msSave', 'paintCells', `${src}\nreturn reMark`)(MS, QD, () => saved++, () => {});
    run();
    expect(MS['2015-3B']._s).toBe('2 / 2');
    expect(MS['2012-3A']._s).toBe('1 / 1');
    expect(MS['2021-3A']).toEqual({ 6: 'b' });
    expect(MS['2030-3A']._s).toBe('1 / 5');
    expect(saved).toBe(1);
    run(); // 変わらなければ保存しない
    expect(saved).toBe(1);
  });
  it('設問を読み込んだら、画面に出す前に数え直す', () => {
    expect(app).toContain('QD=d;reMark();renderQ()');
  });
});

describe('東大リスニング：データの確かめ', () => {
  const q = { lead: '<p>問</p>', body: '<p>本文</p>', ms: [['6', 'a']], key: ['a'], src: '' };
  it('正しい形なら回の数を返す', () => {
    expect(check({ '2007-3A': q, '2007-3B': q }, { '2007-3A': '<p>放送文</p>' })).toEqual({ q: 2, s: 1 });
  });
  it('回の名前の違い・空の放送文・形の違いは止める', () => {
    expect(() => check({ '2007-A': q }, {})).toThrow();
    expect(() => check({ '2007-3A': { lead: 1, body: '' } }, {})).toThrow();
    expect(() => check({}, { '2007-3A': '' })).toThrow();
    expect(() => check([], {})).toThrow();
  });
  it('設問がなく解答だけの回（ans）は、番号と解答の組のリストにする', () => {
    const a = { lead: '', body: '', ans: [['1', 'エ'], ['', 'ア、イ']], src: '' };
    expect(check({ '2001-3A': a }, {})).toEqual({ q: 1, s: 0 });
    expect(() => check({ '2001-3A': { ...a, ans: [] } }, {})).toThrow();
    expect(() => check({ '2001-3A': { ...a, ans: ['エ'] } }, {})).toThrow();
    expect(() => check({ '2001-3A': { ...a, ans: [['1', '']] } }, {})).toThrow();
    expect(() => check({ '2001-3A': { ...a, ms: [['1', ['ア']]] } }, {})).toThrow();
  });
  it('音声の名前（ページの url() と同じ）', () => {
    for (const n of ['2001-3A', '2025-3C', 'kb/1-A', 'kb/10-C', 'kb/Ex-1', 'ks/9-B']) expect(AUDIO_NAME.test(n)).toBe(true);
    for (const n of ['2001-3D', 'kb/1', 'ks/Ex-1', 'xx/1-A', '../2001-3A']) expect(AUDIO_NAME.test(n)).toBe(false);
  });
});

describe('東大リスニング：記録をこの端末とアカウントで合わせる', () => {
  const ls = (m: Record<string, string>) => (k: string) => m[k] ?? null;
  it('localStorage の3つのキーを文書に分ける（書き込みは回ごと）', () => {
    const d = toDocs(
      ls({
        [LS_KEYS.state]: '{"done":{}}',
        [LS_KEYS.marks]: '{"2007-3A":{"6":"a"}}',
        [LS_KEYS.ink]: JSON.stringify({ '2007-3A': [[1, 2]], '2008-3B': [] }),
      }),
    );
    expect(d).toEqual({ state: '{"done":{}}', marks: '{"2007-3A":{"6":"a"}}', 'ink~2007-3A': '[[1,2]]' });
    expect(fromDocs(d)).toEqual({ state: '{"done":{}}', marks: '{"2007-3A":{"6":"a"}}', ink: '{"2007-3A":[[1,2]]}' });
  });
  it('壊れた書き込みは送らない・空なら null', () => {
    expect(toDocs(ls({ [LS_KEYS.ink]: '{' }))).toEqual({});
    expect(fromDocs({ 'ink~2007-3A': '', 'ink~2008-3A': 'x' })).toEqual({ state: null, marks: null, ink: null });
  });
  it('文書ごとに新しいほうを残し、この端末のほうが新しいものを送る', () => {
    const { merged, push } = merge(
      { state: { v: 'L', at: 5 }, marks: { v: 'Lm', at: 1 }, 'ink~a': { v: 'Li', at: 9 } },
      { state: { v: 'R', at: 7 }, marks: { v: 'Rm', at: 3 }, 'ink~b': { v: 'Rb', at: 2 } },
      100,
    );
    expect(merged).toEqual({
      state: { v: 'R', at: 7 },
      marks: { v: 'Rm', at: 3 },
      'ink~a': { v: 'Li', at: 9 },
      'ink~b': { v: 'Rb', at: 2 },
    });
    expect(push).toEqual(['ink~a']);
  });
  it('この端末で初めて合わせる記録（at が 0）は、アカウントになければ送る', () => {
    const { merged, push } = merge({ state: { v: 'L', at: 0 } }, {}, 100);
    expect(merged).toEqual({ state: { v: 'L', at: 100 } });
    expect(push).toEqual(['state']);
  });
  it('消した書き込みは v を空にして送る', () => {
    const { merged, push } = merge({ 'ink~a': { v: '', at: 9 } }, { 'ink~a': { v: 'R', at: 2 } }, 100);
    expect(merged['ink~a']).toEqual({ v: '', at: 9 });
    expect(push).toEqual(['ink~a']);
  });
  it('変わった文書の名前（消えたものも）', () => {
    expect(changed({ state: 'a', 'ink~x': 'b' }, { state: 'a2', marks: 'm' }).sort()).toEqual(['ink~x', 'marks', 'state']);
    expect(changed({ state: 'a' }, { state: 'a' })).toEqual([]);
  });
  it('見張るのは記録の3つのキーだけ', () => {
    expect(isRecordKey(LS_KEYS.state)).toBe(true);
    expect(isRecordKey('kk:theme')).toBe(false);
  });
});

describe('東大リスニング：音声の置き場', () => {
  it('ページの url() の値から、暗号化した音声の場所を作る', async () => {
    const { audioPath } = await import('../src/listen/sync');
    expect(audioPath('audio/2001-3A.mp3')).toBe('/kyotsu-kakomon-data/enc/listen/audio/2001-3A.mp3.bin');
    expect(audioPath('audio/kb/Ex-1.mp3')).toBe('admin/kb/Ex-1.mp3.bin');
    expect(audioPath('audio/ks/10-C.mp3')).toBe('admin/ks/10-C.mp3.bin');
    expect(() => audioPath('audio/../x.mp3')).toThrow();
  });
  it('キムタツ2冊だけが管理者の音声', async () => {
    const { isAdminAudio } = await import('../src/listen/sync');
    expect(isAdminAudio('audio/kb/1-A.mp3')).toBe(true);
    expect(isAdminAudio('audio/ks/1-A.mp3')).toBe(true);
    expect(isAdminAudio('audio/2001-3A.mp3')).toBe(false);
  });
});
