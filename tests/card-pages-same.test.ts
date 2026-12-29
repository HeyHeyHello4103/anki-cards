import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 暗記カードの4ページ（英語・古文漢文・地理・一問一答）は、本体のスクリプト（<script id="app">）にそれぞれ同じ処理の写しを持つ。
// 前は直すたびに4か所を手で直していて、ずれても気づけなかった（2026-12-23 のコードの点検の5）。
// 小さな処理は src/lib/cardCore.ts にまとめた（2026-12-25）。ページに残っている写しのうち、4ページで一字一句同じものは、ここで同じ文字かを確かめる。
// 1ページだけ直してこのテストが落ちたら、ほかの3ページも同じに直す（わざと変えるなら、下の SAME から外して理由を書く）。
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'];
const read = (p: string) => readFileSync(new URL('../' + p + '/index.html', import.meta.url), 'utf8');

/** 本体のスクリプトの、いちばん外側の function・const・let を名前ごとに取り出す（行の頭から、次の行の頭の文まで） */
function defsOf(page: string): Map<string, string> {
  const m = /<script type="text\/x-[a-z0-9]+" id="app">\n([\s\S]*?)<\/script>/.exec(read(page));
  if (!m) throw new Error('本体のスクリプトが見つかりません: ' + page);
  const out = new Map<string, string>();
  let name: string | null = null;
  let buf: string[] = [];
  const end = () => {
    if (name && !out.has(name)) {
      while (buf.length && !buf[buf.length - 1].trim()) buf.pop();
      out.set(name, buf.join('\n'));
    }
    name = null;
    buf = [];
  };
  for (const ln of m[1].split('\n')) {
    const d = /^(?:async\s+)?function\s+(\w+)|^(?:const|let)\s+(\w+)/.exec(ln);
    if (d) {
      end();
      name = d[1] || d[2];
      buf = [ln];
    } else if (/^[^\s})\]]/.test(ln)) end();
    else if (name) buf.push(ln);
  }
  end();
  return out;
}

/** 4ページで一字一句同じでなければならない処理（2026-12-25 時点で同じだったもの） */
const SAME = [
  // 端末の保存・上限
  'lsGet', 'lsSet', 'deckOf', 'CL', 'NEWPER', 'limSec', 'newLimit', 'revToday',
  // 定着度・日ならし・Fの確認
  'STA_ITEMS', 'STA_NAME', 'SPREAD_MIN_IV', 'spreadWin', 'fixDue', 'idHash', 'moveRec',
  // 日付・表示の小さな処理（src/lib/cardCore.ts を指すだけ）
  'startOfDay', 'fmtIv', 'goodIv', 'earlySense', 'mdOf', 'esc', 'listHide', 'lTap',
  // 記録の保存と同期（記録の行き先・送り直し）
  'SRS', 'shardOf', 'canon', 'shardRefs', 'shardCards', 'dirtyShards', 'showSync', 'PUSH_EVERY', 'pushT', 'pushNow', 'saveAll', 'pickRec',
  // 答えが2つ以上のカードの ✓×△
  'markOf', 'setMark', 'paintSense', 'toggleSense', 'setCur', 'judgeSense', 'backSense', 'goNext',
  // 出題・ホームへの今日の残りの知らせ
  'mode', 'deckAll', 'pool', 'deck', 'dueIds', 'todayRef', 'todayReport', 'todaySoon',
  // 開き直しても続きから・×で待っているカード（2026-12-25。戻す絞り込み VIEW_F だけはページごと）
  'relearnIds', 'VIEWKEY', 'viewWait', 'viewKeep', 'viewBack', 'viewDrop',
  // 画面の部品
  'drawLimNow', 'cardEl', 'KB', 'curCard', 'row', 'setMode',
  // 記録を取り込む（tests/rec-import.test.ts でも確かめる）
  'REC_PAGES', 'readRecs', 'mergeRecs', 'setupRecIn',
  // 1つ戻る（2026-12-25。tests/undo.test.ts でも確かめる）
  'UDKEY', 'UNDO', 'undoPush', 'canUndo', 'undoLast', 'drawUndo',
];

/** src/lib/cardCore.ts にまとめたもの（ページは前と同じ名前で CC から受け取るだけ。中身を書き直さない） */
const FROM_CORE: Record<string, RegExp> = {
  startOfDay: /^const startOfDay = CC\.startOfDay;/,
  mdOf: /^const mdOf = CC\.mdOf;/,
  idHash: /^const idHash = CC\.idHash;/,
  fmtIv: /^const fmtIv = CC\.fmtIv;/,
  goodIv: /^const goodIv = CC\.goodIv;/,
  earlySense: /^const earlySense = CC\.earlySense;/,
  esc: /^const esc = CC\.esc;/,
  SPREAD_MIN_IV: /^const SPREAD_MIN_IV = CC\.SPREAD_MIN_IV;/,
  spreadWin: /^const spreadWin = CC\.spreadWin;/,
  moveRec: /^const moveRec = CC\.moveRec;/,
  shardOf: /^const shardOf = k => CC\.shardOf\(k, NSH\);/,
  canon: /^const canon = CC\.canon;/,
  pickRec: /^const pickRec = CC\.pickRec;/,
};

describe('暗記カードの4ページで同じ処理', () => {
  const defs = PAGES.map((p) => [p, defsOf(p)] as const);

  it.each(SAME)('%s は4ページで一字一句同じ', (name) => {
    const texts = defs.map(([p, d]) => [p, d.get(name)] as const);
    for (const [p, t] of texts) expect(t, p + ' に ' + name + ' がありません').toBeTruthy();
    const base = texts[0][1];
    for (const [p, t] of texts) expect(t, p + ' の ' + name + ' が ' + texts[0][0] + ' と違います').toBe(base);
  });

  it.each(Object.keys(FROM_CORE))('%s は src/lib/cardCore.ts のものを使う（ページで書き直していない）', (name) => {
    for (const [p, d] of defs) expect(d.get(name), p).toMatch(FROM_CORE[name]);
  });

  it('「できた」の次の間隔は4ページとも goodIv（前より1日以上のばす。2026-12-28）', () => {
    // 本人の報告「これ昨日丸にしたはずだけどなんかバグってないか」：精選漢文 重要語「已」（忘れた回数5・前回の間隔 明日）が、
    // 「できた」を押しても「明日」のままで毎日出続けていた。易しさ 1.4999… × 1日 を四捨五入して1日になっていたため
    const CC = { goodIv: (iv: number, ef: number) => { const v = iv || 0, m = Math.round(v * ef); return m > v ? m : v + 1; } };
    for (const [p, d] of defs) {
      const src = d.get('schedule');
      expect(src, p).toBeTruthy();
      expect(src, p).toContain('goodIv(s.iv, s.ef)');
      expect(src, p).not.toContain('Math.round(s.iv * s.ef)');
      // ページの schedule をそのまま動かす（wabun は熟語の4つ目の引数があるだけで、熟語でなければ同じ）
      const schedule = new Function('goodIv', 'startOfDay', 'DAY', 'JUKU_KNOWN_IV', src + '\nreturn schedule;')(CC.goodIv, (t: number) => t, 86400000, 30) as
        (st: Record<string, number>, g: number, now: number) => Record<string, number>;
      let st: Record<string, number> = { ef: 1.4999999999999998, iv: 1, reps: 3, due: 0, lapses: 5, first: 0, last: 0 };
      const ivs: number[] = [];
      for (let i = 0; i < 5; i++) { st = schedule(st, 2, 0); ivs.push(st.iv); }
      expect(ivs, p).toEqual([2, 3, 4, 6, 9]);
      // 1回目・2回目の「できた」（1日→3日）と、「あやしい」「できなかった」は前のまま
      expect(schedule({ ef: 2.5, iv: 0, reps: 0, due: 0, lapses: 1, first: 0, last: 0 }, 2, 0).iv, p).toBe(1);
      expect(schedule({ ef: 2.5, iv: 1, reps: 1, due: 0, lapses: 1, first: 0, last: 0 }, 2, 0).iv, p).toBe(3);
      expect(schedule({ ef: 1.35, iv: 1, reps: 2, due: 0, lapses: 5, first: 0, last: 0 }, 1, 0).iv, p).toBe(1);
      expect(schedule({ ef: 1.35, iv: 6, reps: 4, due: 0, lapses: 5, first: 0, last: 0 }, 0, 0).iv, p).toBe(0);
    }
  });

  it('答えが2つ以上のカードは、期限の来た意味があるときだけ、近く期限が来る意味も一緒に評価する（4ページ同じ。2026-12-29）', () => {
    const line = '  if (open.some(Boolean)) recs.forEach((r, i) => { if (!open[i] && earlySense(r, now)) open[i] = true; });';
    for (const [p, d] of defs) {
      const src = d.get('senseState') || '';
      expect(src, p).toContain(line);
      // 期限の来た意味を開いたあと・期限前に出たとき（どれも期限前）の決め方より前
      expect(src.indexOf(line), p).toBeGreaterThan(src.indexOf('  const open = recs.map('));
      expect(src.indexOf(line), p).toBeLessThan(src.indexOf('  if (!open.some(Boolean))'));
    }
  });

  it('src/lib/cardCore.ts は4ページとも bridge.ts より前に読む', () => {
    for (const p of PAGES) {
      const s = read(p);
      const core = s.indexOf('<script type="module" src="/src/lib/cardCorePage.ts"></script>');
      const bridge = s.indexOf('/bridge.ts"></script>');
      expect(core, p).toBeGreaterThan(0);
      expect(core, p).toBeLessThan(bridge);
    }
  });

  it('記録の書き出しは4ページとも同じ形（app・v:1・exported・cards）', () => {
    for (const [p, d] of defs) {
      expect(d.get('expText'), p).toBe('const expText = () => JSON.stringify({app: "' + p + '-cards", v: 1, exported: Date.now(), cards: SRS});');
    }
  });
});
