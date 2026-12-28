import { gridOf, inTable, type Item, type KSet } from '../kakoset/logic';
import type { LimDeck } from '../lib/cardLimits';
import { todayCards } from '../machigai/logic';

/**
 * 勉強ホームの「今日やること」（docs/TODAY.md）の計算。画面と保存からは切り離して、テストできるようにしている。
 *
 * - 過去問セットの項目（kako）：セットの1年度分（大学をまぜたセットは「大学 年度」）。
 *   その年度の大問すべてに、今日（学習日。朝4時区切り）以降の日付の記録が入ったら「済み」。
 * - 暗記カード（和文英訳・古文単語330と精選漢文・地理）：各ページが書く「今日の復習の残り」（users/{uid}/{ページ}/today）から自動で並べる。
 *   残りが0枚になったら「済み」。直近7日に解いたデッキだけを出す。
 * - まちがいカード：users/{uid}/mcard/main から同じように数える。
 * - 自由に書いた項目（free）：手でチェックする。
 */

export type KakoEntry = { id: string; k: 'kako'; set: string; u: string; y: number; label: string };
/** a：勉強ホームのページ（APPS のキー）。あれば「開く」を出す（東大リスニングなど、残りを数えない教材） */
export type FreeEntry = { id: string; k: 'free'; t: string; done: boolean; a?: string };
/** 共通テスト過去問演習の1回分（key は d:回のid・t:回のid。u は数える単位、n はその数） */
export type KyotsuEntry = { id: string; k: 'kyotsu'; key: string; label: string; u: string; n: number; mins?: number };
export type Entry = KakoEntry | FreeEntry | KyotsuEntry;

/** 1日分のリスト（users/{uid}/today/{学習日}）。hide は今日は出さないことにした自動の項目のキー */
/**
 * 朝の案への返事。sig は答えた案の中身、took は今日やることに入れた案、no は×にした案、skip は「今日はいらない」。
 * fix は「これで決めた」（本人の希望・2026-12-11：朝に一度決めたら、その日は目安も順番も変えない。あとから届いた案も出さない）
 * no は 2026-12-13 から：共通テスト過去問演習の「今日やること（共通テスト）」でも案の共テの行を決められる（本人の希望「共テ側でも決められるように」）。
 * そこで答えた行は took・no に入り（fix にはしない）、ここの案からは消える。ここで決めると fix
 */
export type OfferState = { sig: string; took: string[]; no: string[]; skip: boolean; fix: boolean };
export const NO_OFFER_STATE: OfferState = { sig: '', took: [], no: [], skip: false, fix: false };
/**
 * 朝の案で決めた、行ごとの目安と順番。キーは画面の行のキー（項目の id か、暗記カードの行のキー）。
 * m 目安の分（Claude が記録から決めたもの）・p 優先度の順番（1 がいちばん高い）
 */
export type RowMeta = { m?: number; p?: number };
/** その日の行の写し（l 名前・d 済み・m 目安・p 順番）。次の日からの要約で「前の日までの今日やること」に使う */
export type SnapRow = { l: string; d: boolean; m?: number; p?: number };
/** show：「＋ 追加」で足した暗記カード（この1週間に解いていなくても今日は出す。キーは cardRows と同じ） */
/** koff は共通テスト過去問演習が書く、共テ専用の毎朝の案（users/{uid}/kyoffer/today）への返事（2026-12-13〜）。ここでは読んでそのまま書き戻すだけ */
export type DayList = { items: Entry[]; hide: string[]; show: string[]; off: OfferState; koff?: OfferState; meta: Record<string, RowMeta>; snap: SnapRow[]; at: number };
export const EMPTY_DAY: DayList = { items: [], hide: [], show: [], off: NO_OFFER_STATE, meta: {}, snap: [], at: 0 };
export const SNAP_MAX = 30;

/** 暗記カードのページが書く今日の残り。decks はデッキごと（鉄壁の英和・和英、古文単語の日本語訳・例文は別。まだ解いていないデッキは last 0）。n 名前・left 今日の残り・last 最後に解いた時刻 */
export type DeckReport = { n: string; left: number; last: number };
export type CardReport = { day: string; at: number; decks: Record<string, DeckReport> };

export const CARD_SOURCES = [
  { src: 'wabun', short: '和文英訳', app: '英語 復習カード', href: './wabun/' },
  { src: 'kobun330', short: '古文単語330', app: '古文・漢文 復習カード', href: './kobun330/' },
  { src: 'chiri', short: '地理', app: '地理 一問一答カード', href: './chiri/' },
] as const;
/** デッキの名前にこれが入っていれば、頭に short を付けない（古文・漢文 復習カードの精選漢文。2026-12-13） */
const OWN_NAMES: Partial<Record<string, readonly string[]>> = { kobun330: ['精選漢文'] };
/** 今日やることに出すデッキの名前。名前に教材名が入っていなければ頭に付ける（「日本語訳」→「古文単語330 日本語訳」） */
export const deckLabel = (src: string, short: string, n: string) =>
  n.includes(short) || (OWN_NAMES[src] ?? []).some((s) => n.includes(s)) ? n : `${short} ${n}`;
/**
 * 画面に出すときの名前。英語 復習カードのデッキは deckLabel で全部「和文英訳」が頭に付くが、和文英訳の問題ではない鉄壁・和訳表現・英訳表現・自由英作文は
 * 「英語 鉄壁 英和」のように出す（2026-12-28）。元の名前は「AI案に入れてよいもの」や毎朝の案のキーとして保存されているので変えず、見せるときだけ直す
 */
export const shownName = (t: string) => t.replace(/^和文英訳 (?=鉄壁|和訳表現|英訳表現|自由英作文)/, '英語 ');
/** 残りを数えない勉強ホームの教材。「＋ 追加」のその他から、手で済みにする項目として足す（本人の希望・2026-12-11） */
export const APPS = [{ key: 'listen', label: '東大リスニング', href: './listen/' }] as const;
export const appHref = (a?: string) => APPS.find((x) => x.key === a)?.href;
export type CardSource = (typeof CARD_SOURCES)[number]['src'];

/** 暗記カードを出す、最後に解いてからの日数 */
export const RECENT_DAYS = 7;
const DAY_MS = 86_400_000;
/** 自由に書く項目の長さの上限 */
export const FREE_MAX = 60;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** 保存した形を読む（形が違うところは捨てる） */
export function readDay(raw: unknown): DayList {
  if (!isObj(raw)) return EMPTY_DAY;
  const items: Entry[] = [];
  const seen = new Set<string>();
  for (const e of Array.isArray(raw.items) ? raw.items : []) {
    if (!isObj(e) || typeof e.id !== 'string' || !e.id || seen.has(e.id)) continue;
    if (e.k === 'kako' && typeof e.set === 'string' && typeof e.y === 'number') {
      items.push({ id: e.id, k: 'kako', set: e.set, u: typeof e.u === 'string' ? e.u : '', y: e.y, label: typeof e.label === 'string' ? e.label : String(e.y) });
    } else if (e.k === 'kyotsu' && typeof e.key === 'string' && e.key) {
      const ke: KyotsuEntry = { id: e.id, k: 'kyotsu', key: e.key, label: typeof e.label === 'string' ? e.label : e.key, u: typeof e.u === 'string' ? e.u : '問', n: Math.max(0, Math.round(num(e.n))) };
      const km = cleanMins(e.mins);
      if (km) ke.mins = km;
      items.push(ke);
    } else if (e.k === 'free' && typeof e.t === 'string' && e.t.trim()) {
      const fe: FreeEntry = { id: e.id, k: 'free', t: e.t.trim().slice(0, FREE_MAX), done: e.done === true };
      if (typeof e.a === 'string' && APPS.some((x) => x.key === e.a)) fe.a = e.a;
      items.push(fe);
    } else continue;
    seen.add(e.id);
  }
  const hide = Array.isArray(raw.hide) ? [...new Set(raw.hide.filter((h): h is string => typeof h === 'string'))] : [];
  const show = Array.isArray(raw.show) ? [...new Set(raw.show.filter((h): h is string => typeof h === 'string'))] : [];
  const out: DayList = { items, hide, show, off: readOfferState(raw.off), meta: readMeta(raw.meta), snap: readSnap(raw.snap), at: num(raw.at) };
  if (isObj(raw.koff)) out.koff = readOfferState(raw.koff);
  return out;
}

function readOfferState(raw: unknown): OfferState {
  const o = isObj(raw) ? raw : {};
  return {
    sig: typeof o.sig === 'string' ? o.sig : '',
    took: Array.isArray(o.took) ? [...new Set(o.took.filter((t): t is string => typeof t === 'string'))] : [],
    no: Array.isArray(o.no) ? [...new Set(o.no.filter((t): t is string => typeof t === 'string'))] : [],
    skip: o.skip === true,
    fix: o.fix === true,
  };
}

export function readSnap(raw: unknown): SnapRow[] {
  const out: SnapRow[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!isObj(r) || typeof r.l !== 'string' || !r.l) continue;
    const row: SnapRow = { l: r.l.slice(0, FREE_MAX), d: r.d === true };
    const m = cleanMins(r.m);
    if (m) row.m = m;
    if (typeof r.p === 'number' && Number.isInteger(r.p) && r.p >= 1 && r.p <= 99) row.p = r.p;
    out.push(row);
    if (out.length >= SNAP_MAX) break;
  }
  return out;
}

/** 行の写しを作る（同じかどうかは JSON で比べる） */
export const makeSnap = (rows: { label: string; done: boolean; mins?: number; p?: number }[]): SnapRow[] =>
  readSnap(rows.map((r) => ({ l: r.label, d: r.done, m: r.mins, p: r.p })));

/** 目安の分の上限（8時間）。0 や形の違う値は「なし」 */
export const MINS_MAX = 480;
export function cleanMins(v: unknown): number | undefined {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN;
  return n > 0 ? Math.min(n, MINS_MAX) : undefined;
}

export function readMeta(raw: unknown): Record<string, RowMeta> {
  const out: Record<string, RowMeta> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isObj(v)) continue;
    const m: RowMeta = {};
    const mins = cleanMins(v.m);
    if (mins) m.m = mins;
    const p = typeof v.p === 'number' && Number.isInteger(v.p) && v.p >= 1 && v.p <= 99 ? v.p : undefined;
    if (p) m.p = p;
    if (m.m || m.p) out[k] = m;
  }
  return out;
}

/** 朝に決めた順番の行を先に、その順で。あとから足した行（順番なし）はそのあと、今までの順のまま */
export function byPriority<T extends { key: string }>(rows: T[], meta: Record<string, RowMeta>): T[] {
  return rows
    .map((r, i) => ({ r, i, p: meta[r.key]?.p ?? 1000 }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.r);
}

/** 目安の合計と、まだ済んでいない分の合計（分）。目安のない行は数えない */
export function sumMins(rows: { done: boolean; mins?: number }[]): { total: number; left: number; counted: number } {
  let total = 0;
  let left = 0;
  let counted = 0;
  for (const r of rows) {
    if (!r.mins) continue;
    counted++;
    total += r.mins;
    if (!r.done) left += r.mins;
  }
  return { total, left, counted };
}

/** 分を「1時間30分」「45分」「2時間」のように */
export function fmtMins(n: number): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (!h) return `${m}分`;
  return m ? `${h}時間${m}分` : `${h}時間`;
}

export function readReport(raw: unknown): CardReport | null {
  if (!isObj(raw) || typeof raw.day !== 'string' || !isObj(raw.decks)) return null;
  const decks: Record<string, DeckReport> = {};
  for (const [k, d] of Object.entries(raw.decks)) {
    if (!isObj(d)) continue;
    decks[k] = { n: typeof d.n === 'string' && d.n ? d.n : k, left: Math.max(0, Math.round(num(d.left))), last: num(d.last) };
  }
  return { day: raw.day, at: num(raw.at), decks };
}

/** 過去問セットの項目のキー（同じ年度を二重に入れないため） */
export const kakoId = (set: string, u: string, y: number) => `kako:${set}:${u}:${y}`;

/** セットの名前から、後ろの年度（「2001–2026」など）を落とす */
export function setBase(name: string): string {
  return name.replace(/\s*\d{4}(\s*[–〜~-]\s*\d{4})?\s*$/, '').trim() || name;
}

/** セットの表に入っている大学（類題で足したほかの大学の問題は数えない。kakoset/logic.ts の inTable） */
function univs(set: KSet, byId: Map<string, Item>): string[] {
  return [...new Set(set.ids.map((id) => byId.get(id)).filter((it): it is Item => !!it && inTable(set, it)).map((it) => it.u))];
}

export function kakoLabel(set: KSet, byId: Map<string, Item>, u: string, y: number): string {
  const base = setBase(set.name);
  return univs(set, byId).length > 1 && !base.includes(u) ? `${base} ${u} ${y}` : `${base} ${y}`;
}

/** 項目の年度に入っている問題（今のセットの中身から数える） */
export function kakoProblems(set: KSet, byId: Map<string, Item>, u: string, y: number): Item[] {
  return set.ids
    .map((id) => byId.get(id))
    .filter((it): it is Item => !!it && inTable(set, it) && it.y === y && (!u || it.u === u))
    .sort((a, b) => a.n - b.n);
}

/** 今日（day 以降の日付）の記録が入った大問の数 / 大問の数 */
export function kakoProgress(set: KSet, byId: Map<string, Item>, e: KakoEntry, day: string): { done: number; total: number } {
  const ps = kakoProblems(set, byId, e.u, e.y);
  return { done: ps.filter((p) => (set.rec[p.id] ?? []).some((a) => a.d >= day)).length, total: ps.length };
}

export type KakoCandidate = { set: string; u: string; y: number; label: string };

/**
 * 候補：セットと大学ごとに「次の年度」。大問の半分より多く記録がある年度を「解いた年度」とし、
 * 解いた年度のうちいちばん新しい年度の次から、まだ解いていない最初の年度を出す（古い年度から進む人向け）。
 * その先がなければ、その年度より前でいちばん近い、まだ解いていない年度（新しい年度から戻る人向け）。
 * 「最近解いた年度」を基準にすると、年度をとびとびに解く人で古い年度に戻ってしまうので、いちばん新しい年度を基準にする。
 * 解いた年度がなければ、いちばん最近記録のある年度（途中の年度）。記録がなければいちばん古い年度。
 * 1題だけ試しに解いた年度に引っぱられないように、半分を境にしている。すでにリストに入っている年度は出さない。
 * yearOk があれば、その年度だけから選ぶ（毎朝の案の要約に入れる候補。本人が決めた年度の範囲・2026-12-16）
 */
export function kakoCandidates(sets: KSet[], byId: Map<string, Item>, entries: Entry[], yearOk?: (set: KSet, u: string, y: number) => boolean): KakoCandidate[] {
  const have = new Set(entries.map((e) => e.id));
  const out: KakoCandidate[] = [];
  for (const set of sets) {
    const rows = gridOf(set, byId).rows;
    for (const u of [...new Set(rows.map((r) => r.u))]) {
      const mine = rows
        .filter((r) => r.u === u && (!yearOk || yearOk(set, u, r.y)))
        .map((r) => {
          const ps = r.cells.filter((c): c is Item => !!c);
          const days = ps.flatMap((it) => (set.rec[it.id] ?? []).map((a) => a.d));
          const recorded = ps.filter((it) => (set.rec[it.id] ?? []).length > 0).length;
          return { y: r.y, worked: recorded * 2 > ps.length, last: days.length ? days.reduce((a, b) => (a > b ? a : b)) : '' };
        })
        .sort((a, b) => a.y - b.y);
      const latest = (list: typeof mine) => list.reduce<(typeof mine)[number] | null>((best, r) => (!best || r.last > best.last || (r.last === best.last && r.y > best.y) ? r : best), null);
      const worked = mine.filter((r) => r.worked);
      let next: (typeof mine)[number] | undefined;
      if (worked.length) {
        const anchor = Math.max(...worked.map((r) => r.y));
        next = mine.find((r) => r.y > anchor && !r.worked) ?? [...mine].reverse().find((r) => r.y < anchor && !r.worked);
      } else {
        next = latest(mine.filter((r) => r.last)) ?? mine[0];
      }
      if (!next || have.has(kakoId(set.id, u, next.y))) continue;
      out.push({ set: set.id, u, y: next.y, label: kakoLabel(set, byId, u, next.y) });
    }
  }
  return out;
}

/**
 * 解いた記録のある過去問セットと大学（`セットのid:大学`）。毎朝の Claude が読む要約の候補には、ここにあるものだけを入れる
 * （本人の希望・2026-12-12「履歴に一回も出てないようなやつは入れないであげて」。「＋ 追加」の候補はそのまま）
 */
export function kakoTried(sets: KSet[], byId: Map<string, Item>): Set<string> {
  const out = new Set<string>();
  for (const set of sets) {
    for (const id of set.ids) {
      const it = byId.get(id);
      if (it && inTable(set, it) && (set.rec[id] ?? []).length > 0) out.add(`${set.id}:${it.u}`);
    }
  }
  return out;
}

/** 「＋ 追加」の二次試験：科目ごとに、セットと大学の年度（新しい順）。state は解いた（大問の半分より多く記録）・途中・まだ、next は次の年度の候補 */
export type KakoYear = { y: number; label: string; state: 'done' | 'part' | 'none'; next: boolean; have: boolean };
export type KakoBrowse = { subj: string; groups: { set: string; u: string; title: string; years: KakoYear[] }[] };
export function kakoBrowse(sets: KSet[], byId: Map<string, Item>, entries: Entry[]): KakoBrowse[] {
  const have = new Set(entries.map((e) => e.id));
  const next = new Set(kakoCandidates(sets, byId, []).map((c) => kakoId(c.set, c.u, c.y)));
  const out: KakoBrowse[] = [];
  for (const set of sets) {
    const items = set.ids.map((id) => byId.get(id)).filter((it): it is Item => !!it);
    if (!items.length) continue;
    const cnt = new Map<string, number>();
    for (const it of items) cnt.set(it.s, (cnt.get(it.s) ?? 0) + 1);
    const subj = [...cnt].sort((a, b) => b[1] - a[1])[0][0] || setBase(set.name);
    const rows = gridOf(set, byId).rows;
    const us = [...new Set(rows.map((r) => r.u))];
    let b = out.find((x) => x.subj === subj);
    if (!b) out.push((b = { subj, groups: [] }));
    for (const u of us) {
      const years: KakoYear[] = rows
        .filter((r) => r.u === u)
        .map((r) => {
          const ps = r.cells.filter((c): c is Item => !!c);
          const rec = ps.filter((it) => (set.rec[it.id] ?? []).length > 0).length;
          const id = kakoId(set.id, u, r.y);
          return { y: r.y, label: kakoLabel(set, byId, u, r.y), state: rec * 2 > ps.length ? 'done' : rec > 0 ? 'part' : 'none', next: next.has(id), have: have.has(id) } as KakoYear;
        })
        .sort((a, c) => c.y - a.y);
      const base = setBase(set.name);
      b.groups.push({ set: set.id, u, title: us.length > 1 && !base.includes(u) ? `${base} ${u}` : base, years });
    }
  }
  return out;
}

/** 「＋ 追加」のその他：暗記カードのデッキすべて（この1週間に解いていないものも）。state は今日出ている・今日は外した・出ていない */
export type DeckPick = { key: string; label: string; group: string; href: string; state: 'on' | 'hidden' | 'off' };
export function deckPicks(reports: Partial<Record<CardSource, CardReport | null>>, now: number, dayStart: number, hide: string[], show: string[]): DeckPick[] {
  const on = new Set(cardRows(reports, now, dayStart, hide, show).map((r) => r.key));
  const out: DeckPick[] = [];
  for (const { src, app, href } of CARD_SOURCES) {
    const r = reports[src];
    if (!r) continue;
    const decks = Object.entries(r.decks).sort((a, b) => b[1].last - a[1].last);
    for (const [dk, d] of decks) {
      const key = `${src}:${dk}`;
      out.push({ key, label: d.n, group: app, href, state: on.has(key) ? 'on' : hide.includes(key) ? 'hidden' : 'off' });
    }
  }
  return out;
}

/**
 * 一度でも解いた暗記カードのデッキのキー（`ページ:デッキ`）。朝の案に、この1週間に解いていないデッキが出たときも、その行を出して番号を付けるため。
 * まだ1枚も解いていないデッキ（last 0）は入れない
 */
export function usedDeckKeys(reports: Partial<Record<CardSource, CardReport | null>>): string[] {
  const out: string[] = [];
  for (const { src } of CARD_SOURCES) {
    const r = reports[src];
    if (!r) continue;
    for (const [dk, d] of Object.entries(r.decks)) if (d.last > 0) out.push(`${src}:${dk}`);
  }
  return out;
}

/** 毎朝の Claude が読む要約に入れる、使ったことのある暗記カード（最近解いた順。名前は今日やることの行と同じ）。dayOf は時刻を学習日に直す */
export function deckLines(
  reports: Partial<Record<CardSource, CardReport | null>>,
  dayStart: number,
  dayOf: (t: number) => string,
  machigai: { last: number; left: number } | null,
): string[] {
  const list: { label: string; last: number; left: number | null }[] = [];
  for (const { src, short } of CARD_SOURCES) {
    const r = reports[src];
    if (!r) continue;
    const fresh = r.at >= dayStart;
    for (const d of Object.values(r.decks)) {
      if (!(d.last > 0)) continue;
      list.push({ label: deckLabel(src, short, d.n), last: d.last, left: fresh ? d.left : null });
    }
  }
  if (machigai && machigai.last > 0) list.push({ label: 'まちがいカード', last: machigai.last, left: machigai.left });
  return list
    .sort((a, b) => b.last - a.last)
    .map((x) => `- ${x.label}（最後に解いた日 ${dayOf(x.last)}${x.left === null ? '' : `、今日の残り ${x.left}枚`}）`);
}

/** 自分で書く項目の頭に付けられる科目（本人の希望・2026-12-11） */
export const FREE_SUBJ = ['英語', '数学', '国語', '物理', '化学', '地理'] as const;

export type CardRow = {
  key: string;
  label: string;
  href: string;
  /** 今日の残り。今日まだそのページを開いていなくて分からないときは null */
  left: number | null;
  done: boolean;
};

/** 暗記カードの自動の項目。dayStart は学習日の始まり（朝4時）の時刻 */
export function cardRows(reports: Partial<Record<CardSource, CardReport | null>>, now: number, dayStart: number, hide: string[], show: string[] = []): CardRow[] {
  const out: CardRow[] = [];
  for (const { src, short, href } of CARD_SOURCES) {
    const r = reports[src];
    if (!r) continue;
    const fresh = r.at >= dayStart;
    for (const [dk, d] of Object.entries(r.decks)) {
      const key = `${src}:${dk}`;
      if (hide.includes(key) || (d.last < now - RECENT_DAYS * DAY_MS && !show.includes(key))) continue;
      const label = deckLabel(src, short, d.n);
      out.push({ key, label, href, left: fresh ? d.left : null, done: fresh && d.left === 0 });
    }
  }
  return out;
}

/** まちがいカードの自動の項目。cards は users/{uid}/mcard/main の cards、lim はその上限設定（残りはまちがいカードの「今日の復習」と同じ数え方） */
export function machigaiRow(
  cards: Record<string, { bad?: unknown; at?: number; s?: { due: number; lr: number | null; fr?: number; l?: number } }>,
  now: number,
  hide: string[],
  show: string[] = [],
  lim?: LimDeck,
): CardRow | null {
  const key = 'machigai';
  if (hide.includes(key)) return null;
  const list = Object.values(cards).filter((c) => !c.bad);
  const last = Math.max(0, ...list.map((c) => c.s?.lr ?? 0));
  if (last < now - RECENT_DAYS * DAY_MS && !show.includes(key)) return null;
  const left = todayCards(cards, lim, now).list.length;
  return { key, label: 'まちがいカード', href: '#/machigai', left, done: left === 0 };
}

/** 自由に書く項目の id */
export function newEntryId(now = Date.now()): string {
  return 'f' + now.toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ── 朝の案（Claude が毎朝出す今日の案。docs/TODAY.md） ── */

/** 案は1日に8つまで、1つ60字まで（firestore.rules の inbox と合わせる） */
export const OFFER_MAX = 8;

/** items は優先度の高い順。mins は items と同じ並びの目安の分（ないものは null。古い形の案は mins なし） */
export type Offer = { day: string; items: string[]; mins: (number | null)[]; note: string };

/** users/{uid}/inbox/{合言葉} を読む。ログインなしで書ける場所なので、形が違うところは捨てる */
export function readOffer(raw: unknown): Offer | null {
  if (!isObj(raw) || typeof raw.day !== 'string' || !Array.isArray(raw.items)) return null;
  const rawMins = Array.isArray(raw.mins) ? raw.mins : [];
  const items: string[] = [];
  const mins: (number | null)[] = [];
  raw.items.forEach((t, i) => {
    if (typeof t !== 'string' || items.length >= OFFER_MAX) return;
    const s = t.replace(/\s+/g, ' ').trim().slice(0, FREE_MAX);
    if (!s || items.includes(s)) return;
    items.push(s);
    mins.push(cleanMins(rawMins[i]) ?? null);
  });
  if (!items.length) return null;
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : '';
  return { day: raw.day, items, mins, note };
}

export const offerSig = (o: Offer) => o.day + '\n' + o.items.join('\n');

/** まだ答えていない案（今日の案でなければ、なし。今日もう決めていれば、あとから届いた案も出さない） */
export function offerLeft(o: Offer | null, day: string, off: OfferState): string[] {
  if (!o || o.day !== day || off.fix) return [];
  if (off.sig !== offerSig(o)) return o.items;
  if (off.skip) return [];
  return o.items.filter((t) => !off.took.includes(t) && !off.no.includes(t));
}

/**
 * 決めたときの返事。前に共通テスト側で同じ案の一部に答えていれば、その○×も残す（2026-12-13）。
 * order は ○にした案（前の分も）を案の順に並べたもの（順番 p は order の何番目か）
 */
export function decidedOff(o: Offer, prev: OfferState, picked: string[], declined: string[]): { off: OfferState; order: string[]; before: string[] } {
  const sig = offerSig(o);
  const same = prev.sig === sig;
  const before = same ? prev.took.filter((t) => !picked.includes(t) && !declined.includes(t)) : [];
  const took = [...new Set([...before, ...picked])];
  const no = [...new Set([...(same ? prev.no.filter((t) => !picked.includes(t)) : []), ...declined])];
  return { off: { sig, took, no, skip: took.length === 0, fix: true }, order: o.items.filter((t) => took.includes(t)), before };
}

const norm = (t: string) => t.replace(/\s+/g, ' ').trim();

/** 案の文が過去問セットの年度の名前（「東大 化学 2015」など）と同じなら、その年度（自動で済みが付く項目にする） */
export function matchKako(t: string, sets: KSet[], byId: Map<string, Item>): KakoCandidate | null {
  const want = norm(t);
  for (const set of sets) {
    for (const r of gridOf(set, byId).rows) {
      const label = kakoLabel(set, byId, r.u, r.y);
      if (norm(label) === want) return { set: set.id, u: r.u, y: r.y, label };
    }
  }
  return null;
}

/** 案の文が暗記カードの行の名前（「和文英訳 東大」など）と同じなら、その行のキー（項目は足さず、目安と順番だけ付ける） */
export function matchCardKey(t: string, rows: { key: string; label: string }[]): string | null {
  const want = norm(t);
  return rows.find((r) => norm(r.label) === want)?.key ?? null;
}

/** 要約の、本人が書いた要望（長期の目標など）の見出し（毎朝の案作りの fallbackDigest と同じ。2026-12-16「AI案の要望」に） */
export const GOAL_HEAD = '# 本人が書いた要望（長期の目標・仕上げたいこと・案への希望）';
/** 要望（長期の目標）の長さの上限 */
export const GOAL_MAX = 1000;

/* ── 共通テスト過去問演習（別のリポジトリ kyotsu-kakomon。その src/home-sum.js が users/{uid}/kakomon_home/sum に書く） ── */

/** 大問ごと：n 番号・m 目安の分（共通テスト側の解く画面と同じ目安）・w いつか解いた・t 今日解いた */
export type KyDai = { n: number; m: number; w: boolean; t: boolean };
/** k キー・l 名前・u 単位（問・大問）・n 全体の数・t 今日の数・c 候補なら true・ds 大問ごと（古いまとめにはない） */
/**
 * s 科目のコード・g 解き方（d 設問別か大問別・t 通し・r 解き直し）・y 年度・e 回の名前（「2024 本試」など）・w 0 まだ・1 途中・2 解いた。
 * これらは科目と年度から選ぶための一覧（共通テスト側の cat）から付く
 */
export type KyotsuItem = { k: string; l: string; u: string; n: number; t: number; c: boolean; ds?: KyDai[]; s?: string; g?: 'd' | 't' | 'r'; y?: number; e?: string; w?: number };
/** subj：科目（一覧の順）。s 科目のコード・n 名前・u 設問別か大問別の単位 */
export type KySubj = { s: string; n: string; u: string };
export type KyotsuSum = { day: string; items: KyotsuItem[]; subj: KySubj[] };

export function readKyotsuSum(raw: unknown): KyotsuSum | null {
  if (!isObj(raw) || typeof raw.day !== 'string' || !Array.isArray(raw.items)) return null;
  const items: KyotsuItem[] = [];
  for (const x of raw.items) {
    if (!isObj(x) || typeof x.k !== 'string' || !x.k || typeof x.l !== 'string' || !x.l) continue;
    const it: KyotsuItem = { k: x.k, l: x.l.slice(0, FREE_MAX), u: x.u === '大問' ? '大問' : '問', n: Math.max(0, Math.round(num(x.n))), t: Math.max(0, Math.round(num(x.t))), c: x.c === 1 || x.c === true };
    const ds = readDais(x.ds);
    if (ds) it.ds = ds;
    if (isKyRedo(it.k)) {
      it.s = it.k.slice(2);
      it.g = 'r';
    }
    items.push(it);
  }
  // 科目と年度から選ぶための一覧（本人の希望・2026-12-11）。items にない回は c:false で足す
  const subj: KySubj[] = [];
  const byK = new Map(items.map((it) => [it.k, it]));
  for (const c of Array.isArray(raw.cat) ? raw.cat : []) {
    if (!isObj(c) || typeof c.n !== 'string' || !c.n || !Array.isArray(c.ex)) continue;
    const code = typeof c.s === 'string' && c.s ? c.s : c.n;
    const unit = c.u === '大問' ? '大問' : '問';
    subj.push({ s: code, n: c.n.slice(0, FREE_MAX), u: unit });
    for (const x of c.ex) {
      if (!isObj(x) || typeof x.k !== 'string' || !x.k || typeof x.l !== 'string' || !x.l) continue;
      const g = x.g === 't' ? 't' : 'd';
      const add = { s: code, g, y: Math.round(num(x.y)), e: typeof x.e === 'string' && x.e ? x.e.slice(0, FREE_MAX) : String(x.y), w: x.w === 2 ? 2 : x.w === 1 ? 1 : 0 } as const;
      const have = byK.get(x.k);
      if (have) {
        Object.assign(have, add);
        continue;
      }
      const it: KyotsuItem = { k: x.k, l: x.l.slice(0, FREE_MAX), u: g === 't' ? '大問' : unit, n: Math.max(0, Math.round(num(x.n))), t: 0, c: false, ...add };
      const ds = typeof x.d === 'string' ? readDaiStr(x.d) : null;
      if (ds) it.ds = ds;
      items.push(it);
      byK.set(it.k, it);
    }
  }
  return { day: raw.day, items, subj };
}

/** 共通テスト側の cat の大問ごと（"番号:分:いつか解いた:今日解いた" を , でつないだ文） */
export function readDaiStr(t: string): KyDai[] | null {
  const out: KyDai[] = [];
  for (const p of t.split(',')) {
    const [n, m, w, td] = p.split(':').map(Number);
    if (!Number.isFinite(n)) continue;
    out.push({ n, m: Math.max(1, Math.round(Number.isFinite(m) ? m : 0)), w: w === 1, t: td === 1 });
  }
  return out.length ? out : null;
}

function readDais(raw: unknown): KyDai[] | null {
  if (!Array.isArray(raw)) return null;
  const out: KyDai[] = [];
  for (const d of raw) {
    if (!isObj(d) || typeof d.n !== 'number') continue;
    out.push({ n: d.n, m: Math.max(1, Math.round(num(d.m))), w: d.w === 1 || d.w === true, t: d.t === 1 || d.t === true });
  }
  return out.length ? out : null;
}

export const kyotsuId = (key: string) => `kt:${key}`;
export const kyotsuEntry = (it: KyotsuItem): KyotsuEntry => ({ id: kyotsuId(it.k), k: 'kyotsu', key: it.k, label: it.l, u: it.u, n: it.n });

/** 候補：科目と解き方ごとの次の回（共通テスト側で決めたもの）。すでにリストにある回は出さない */
export function kyotsuCandidates(sum: KyotsuSum | null, entries: Entry[]): KyotsuItem[] {
  if (!sum) return [];
  const have = new Set(entries.map((e) => e.id));
  return sum.items.filter((it) => it.c && !have.has(kyotsuId(it.k)));
}

/** 「＋ 追加」の共通テスト：科目ごとに、今日の解き直し・次の回（おすすめ）と、解き方ごとの全部の回（新しい年度から）。すでにリストにある回にも印を付ける */
export type KyBrowse = { s: string; n: string; pick: KyotsuItem[]; modes: { g: 'd' | 't'; tag: string; list: (KyotsuItem & { have: boolean })[] }[] };
export function kyotsuBrowse(sum: KyotsuSum | null, entries: Entry[]): KyBrowse[] {
  if (!sum) return [];
  const have = new Set(entries.map((e) => e.id));
  const cands = kyotsuCandidates(sum, entries);
  const out: KyBrowse[] = [];
  for (const sj of sum.subj) {
    const mine = sum.items.filter((it) => it.s === sj.s);
    const pick = cands.filter((it) => it.s === sj.s).sort((a, b) => (a.g === 'r' ? -1 : 0) - (b.g === 'r' ? -1 : 0));
    const modes: KyBrowse['modes'] = [];
    for (const g of ['d', 't'] as const) {
      const list = mine
        .filter((it) => it.g === g)
        .sort((a, b) => (b.y ?? 0) - (a.y ?? 0) || (a.e ?? '').localeCompare(b.e ?? '', 'ja'))
        .map((it) => ({ ...it, have: have.has(kyotsuId(it.k)) }));
      if (list.length) modes.push({ g, tag: g === 't' ? '通し' : sj.u === '大問' ? '大問別' : '設問別', list });
    }
    if (pick.length || modes.length) out.push({ s: sj.s, n: sj.n, pick, modes });
  }
  return out;
}

/**
 * 今日解いた数 / 全体の数。まとめの日付が今日（学習日）でなければ、今日はまだ0。
 * 共通テスト側の記録は暦の日付なので、0時〜4時に解いた分は次の日の分として数えられる。
 */
export function kyotsuProgress(sum: KyotsuSum | null, e: KyotsuEntry, day: string): { done: number; total: number } {
  const it = sum?.items.find((x) => x.k === e.key);
  const total = it?.n || e.n;
  return { done: sum && sum.day === day && it ? Math.min(it.t, total) : 0, total };
}

/** 時間を入れたときに、目安の合計がその時間の1割増しまでなら入れる */
export const KY_SLACK = 1.1;

/**
 * 入れた時間（分）に見合う大問（本人の希望・2026-12-11：共通テスト演習は時間で区切らず、時間に見合った大問数を出して、その数を解いたら済み）。
 * まだ解いていない大問（今日解いた大問も含む）を番号の順に先に、そのあとに前に解いた大問。目安を足していき、時間の1割増しまでに収まる分（少なくとも1つ）。
 * 今日解いた大問は先の組に残るので、解き進めても選ぶ大問は変わらない
 */
export function kyotsuPlan(ds: KyDai[], mins: number): number[] {
  const byN = (a: KyDai, b: KyDai) => a.n - b.n;
  const order = [...ds.filter((d) => !d.w || d.t).sort(byN), ...ds.filter((d) => d.w && !d.t).sort(byN)];
  const out: number[] = [];
  let acc = 0;
  for (const d of order) {
    if (out.length && acc + d.m > mins * KY_SLACK) break;
    acc += d.m;
    out.push(d.n);
  }
  return out.sort((a, b) => a - b);
}

/** 大問の番号を「第1〜3問」「第1・3問」のように */
export function daiText(ns: number[]): string {
  if (!ns.length) return '';
  const u = [...new Set(ns)].sort((a, b) => a - b);
  const contiguous = u.every((n, i) => i === 0 || n === u[i - 1] + 1);
  if (u.length === 1) return `第${u[0]}問`;
  return contiguous ? `第${u[0]}〜${u[u.length - 1]}問` : `第${u.join('・')}問`;
}

/**
 * 共通テストの項目の進み。時間を入れていて、まとめに大問ごとの記録があれば、その時間に見合う大問の数を解いたら済み（plan に選んだ大問）。
 * そうでなければ今までどおり、回の全部を今日解いたら済み
 */
export function kyotsuState(
  sum: KyotsuSum | null,
  e: KyotsuEntry,
  day: string,
): { plan: number[] | null; need: number; done: number; isDone: boolean; total: number; noDs: boolean } {
  const it = sum?.items.find((x) => x.k === e.key);
  const ds = it?.ds?.map((d) => ({ ...d, t: sum?.day === day && d.t }));
  if (e.mins && ds) {
    const plan = kyotsuPlan(ds, e.mins);
    const doneN = ds.filter((d) => d.t).length;
    return { plan, need: plan.length, done: Math.min(doneN, plan.length), isDone: doneN >= plan.length, total: ds.length, noDs: false };
  }
  const p = kyotsuProgress(sum, e, day);
  return { plan: null, need: p.total, done: p.done, isDone: p.total > 0 && p.done >= p.total, total: p.total, noDs: !ds };
}

/** 共通テストの回・解き直しの名前の形（共通テスト側の src/home-sum.js が付ける「共テ … （設問別・大問別・通し・解き直し）」） */
export const KY_LABEL = /^共テ .+（(設問別|大問別|通し|解き直し)）$/;
/** 今日の解き直し（共通テスト側のキーが r: で始まる。名前は「共テ 科目（解き直し）」）。ds の n は問の順の番号 */
export const isKyRedo = (key: string) => key.startsWith('r:');

/**
 * 解き直しの案を自由な文で書いたとき（「共テ地理の解き直し（今日の76問…）」など）、科目が1つに決まればその科目の解き直し。
 * 科目名の区切り（，・）ごとの頭の2文字が文に入っている解き直しが、ちょうど1つのときだけ（「国語・物理」のように2つなら決めない）
 */
export function matchKyRedo(t: string, sum: KyotsuSum | null): KyotsuItem | null {
  const s = t.trim();
  if (!sum || !/^共テ/.test(s) || !/解き直し|復習/.test(s)) return null;
  const hit = sum.items.filter((it) => {
    if (!isKyRedo(it.k)) return false;
    const name = it.l.replace(/^共テ\s*/, '').replace(/（解き直し）$/, '');
    return name.split(/[，,・]/).some((p) => p.trim().length >= 2 && s.includes(p.trim().slice(0, 2)));
  });
  return hit.length === 1 ? hit[0] : null;
}

/** 共通テストの案の行（時間を本人が入れる行）か：回・解き直しの名前、または「共テ」で始まる解き直し・復習の文 */
export function isKyOfferText(t: string, sum: KyotsuSum | null): boolean {
  const s = t.trim();
  return !!matchKyotsu(s, sum) || KY_LABEL.test(s) || (/^共テ/.test(s) && /解き直し|復習/.test(s));
}

/** 時間に見合うノルマの文（回は「第1〜3問（3大問）」、解き直しは「3問」）。まとめに大問ごとの記録がなければ null */
export function kyQuota(sum: KyotsuSum | null, it: KyotsuItem, mins: number, day: string): string | null {
  const st = kyotsuState(sum, { ...kyotsuEntry(it), mins }, day);
  if (!st.plan) return null;
  return isKyRedo(it.k) ? `${st.need}${it.u}` : `${daiText(st.plan)}（${st.need}大問）`;
}

/** 案の文が共通テストの回の名前（「共テ 物理 2020 本試（設問別）」など）と同じなら、その回 */
export function matchKyotsu(t: string, sum: KyotsuSum | null): KyotsuItem | null {
  const want = norm(t);
  return sum?.items.find((it) => norm(it.l) === want) ?? null;
}

/* ── 毎朝の Claude が読む要約（users/{uid}/digest/{合言葉} の home。docs/TODAY.md） ── */

/** 年の並びを「1998〜2009、2026」のように */
export function yearSpan(ys: number[]): string {
  const u = [...new Set(ys)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < u.length; ) {
    let j = i;
    while (j + 1 < u.length && u[j + 1] === u[j] + 1) j++;
    parts.push(i === j ? String(u[i]) : `${u[i]}〜${u[j]}`);
    i = j + 1;
  }
  return parts.join('、');
}

/** 前の日の今日やることを要約の行に（済みの印・目安）。dayRows は過去の日のリストから作った行 */
export function historyLines(days: { day: string; rows: DigestRow[] }[]): string[] {
  const out: string[] = [];
  for (const d of [...days].sort((a, b) => (a.day < b.day ? 1 : -1))) {
    if (!d.rows.length) continue;
    const done = d.rows.filter((r) => r.done).length;
    const s = sumMins(d.rows);
    out.push(`- ${d.day}：${done}/${d.rows.length} 済み${s.counted ? `（目安 ${fmtMins(s.total)}、済んでいない分 ${fmtMins(s.left)}）` : ''}`);
    for (const r of d.rows) out.push(`  - [${r.done ? 'x' : ' '}] ${r.label}${r.mins ? `（目安 ${fmtMins(r.mins)}）` : ''}`);
  }
  return out;
}

/** 秒の並びの平均を分で（記録のない時は null） */
const avgMin = (secs: number[]) => (secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length / 60) : null);

/** 過去問セットの進み具合（セットと大学ごとに、解いた年度・途中の年度・最後に解いた日・かかった時間の平均） */
export function kakoOverview(sets: KSet[], byId: Map<string, Item>): string[] {
  const out: string[] = [];
  for (const set of sets) {
    const rows = gridOf(set, byId).rows;
    for (const u of [...new Set(rows.map((r) => r.u))]) {
      const mine = rows.filter((r) => r.u === u);
      const worked: number[] = [];
      const part: number[] = [];
      let last = '';
      // かかった時間（t は秒）。大問1つあたりと、1年度（大問をすべて解いた年度）あたり
      const perQ: number[] = [];
      const perY: number[] = [];
      for (const r of mine) {
        const ps = r.cells.filter((c): c is Item => !!c);
        const rec = ps.filter((it) => (set.rec[it.id] ?? []).length > 0).length;
        for (const it of ps) for (const a of set.rec[it.id] ?? []) if (a.d > last) last = a.d;
        for (const it of ps) for (const a of set.rec[it.id] ?? []) if (a.t && a.t > 0) perQ.push(a.t);
        const firstT = ps.map((it) => (set.rec[it.id] ?? []).find((a) => a.t && a.t > 0)?.t ?? 0);
        if (ps.length && firstT.every((t) => t > 0)) perY.push(firstT.reduce((a, b) => a + b, 0));
        if (rec * 2 > ps.length) worked.push(r.y);
        else if (rec > 0) part.push(r.y);
      }
      if (!worked.length && !part.length) continue;
      const name = kakoLabel(set, byId, u, 0).replace(/\s*0$/, '');
      const q = avgMin(perQ);
      const y = avgMin(perY);
      out.push(
        `- ${name}：解いた年度 ${worked.length ? yearSpan(worked) : 'なし'}（${worked.length}/${mine.length}年度）` +
          (part.length ? `、途中 ${yearSpan(part)}` : '') +
          (last ? `、最後に解いた日 ${last}` : '') +
          (q !== null ? `、かかった時間の平均 大問1つ ${fmtMins(Math.max(1, q))}（${perQ.length}回）` : '') +
          (y !== null ? `・1年度 ${fmtMins(Math.max(1, y))}（${perY.length}年度）` : ''),
      );
    }
  }
  return out;
}

export type DigestRow = { label: string; sub: string; done: boolean; mins?: number; p?: number };

/** 毎朝の Claude に渡す要約（Markdown）。今日やることの中身と、次の候補、過去問セットの進み具合 */
export function homeDigest(p: { day: string; rows: DigestRow[]; kako: string[]; kyotsu: string[]; overview: string[]; goal?: string; history?: string[]; kinds?: string[]; decks?: string[] }): string {
  const out: string[] = [];
  if (p.goal?.trim()) out.push(GOAL_HEAD, '', p.goal.trim(), '');
  if (p.kinds?.length) out.push('# 平日と休日（その日の案は、目安の合計をこの上限までにする）', '', ...p.kinds, '');
  out.push(`# 勉強ホームの今日やること（学習日 ${p.day}、朝4時区切り）`, '');
  if (p.rows.length) {
    for (const r of p.rows) {
      const tags = [r.p ? `順番 ${r.p}` : '', r.mins ? `目安 ${fmtMins(r.mins)}` : ''].filter(Boolean);
      out.push(`- [${r.done ? 'x' : ' '}] ${r.label}（${r.sub}）${tags.length ? ' ／ ' + tags.join('・') : ''}`);
    }
  } else out.push('- まだ何も入っていません');
  if (p.history?.length) out.push('', '## 前の日までの今日やること（新しい順。[x] は済み、目安は朝に決めた分）', ...p.history);
  out.push('', '## 「＋ 追加」に出ている候補（この名前のまま案に書くと、自動で済みが付く項目になります。「共テ」で始まる共通テスト過去問の回と解き直しは目安を付けません。本人がその日の時間を入れると、それに見合う大問数・問題数が出ます）');
  const cands = [...p.kako, ...p.kyotsu];
  if (cands.length) for (const c of cands) out.push(`- ${c}`);
  else out.push('- なし');
  if (p.overview.length) out.push('', '## 過去問セットの進み具合（大問の半分より多く記録がある年度を「解いた年度」）', ...p.overview);
  if (p.decks) {
    out.push('', '## 使ったことのある暗記カード（この名前のまま案に書くと、今日やることのその行になります。ここにないデッキはまだ1枚も解いていません）');
    if (p.decks.length) out.push(...p.decks);
    else out.push('- なし');
  }
  return out.join('\n') + '\n';
}

/** 合言葉（推測されない長さの英数字） */
export function newOfferCode(): string {
  const a = new Uint8Array(20);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join('') + Date.now().toString(36);
}

/* ── 平日と休日（本人の希望・2026-12-11：案の目安の合計を、平日はおよそ8時間・休日はおよそ16時間までにする） ── */

export type DayKind = 'w' | 'h';
/** 目安の合計の上限（分） */
export const DAY_CAP: Record<DayKind, number> = { w: 480, h: 960 };
export const KIND_NAME: Record<DayKind, string> = { w: '平日', h: '休日' };
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** 曜日（0 日曜〜6 土曜）。day は YYYY-MM-DD */
export const weekday = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay();
const nextDay = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') + DAY_MS).toISOString().slice(0, 10);

/** その年の日本の祝日（振替休日・国民の休日を含む）。2020年以降の決まり */
export function jpHolidays(y: number): Set<string> {
  const nthMon = (m: number, n: number) => {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return ymd(y, m, 1 + ((8 - first) % 7) + (n - 1) * 7);
  };
  const k = y - 1980;
  const base = [
    ymd(y, 1, 1),
    nthMon(1, 2),
    ymd(y, 2, 11),
    ymd(y, 2, 23),
    ymd(y, 3, Math.floor(20.8431 + 0.242194 * k - Math.floor(k / 4))),
    ymd(y, 4, 29),
    ymd(y, 5, 3),
    ymd(y, 5, 4),
    ymd(y, 5, 5),
    nthMon(7, 3),
    ymd(y, 8, 11),
    nthMon(9, 3),
    ymd(y, 9, Math.floor(23.2488 + 0.242194 * k - Math.floor(k / 4))),
    nthMon(10, 2),
    ymd(y, 11, 3),
    ymd(y, 11, 23),
  ];
  const set = new Set(base);
  // 国民の休日：祝日にはさまれた日
  for (const d of base) {
    const mid = nextDay(d);
    if (!set.has(mid) && set.has(nextDay(mid)) && weekday(mid) !== 0) set.add(mid);
  }
  // 振替休日：日曜の祝日のあと、最初の祝日でない日
  for (const d of [...set].sort()) {
    if (weekday(d) !== 0) continue;
    let n = nextDay(d);
    while (set.has(n)) n = nextDay(n);
    set.add(n);
  }
  return set;
}

/** 本人が選んだ平日・休日（users/{uid}/home/days の k）を読む。日付と w・h だけ */
export function readKinds(raw: unknown): Record<string, DayKind> {
  const out: Record<string, DayKind> = {};
  if (!isObj(raw)) return out;
  for (const [d, v] of Object.entries(raw)) if (DAY_RE.test(d) && (v === 'w' || v === 'h')) out[d] = v;
  return out;
}

/** 土日・祝日なら休日。本人が選んだ日はそれに従う */
export function autoKind(day: string): DayKind {
  const w = weekday(day);
  return w === 0 || w === 6 || jpHolidays(Number(day.slice(0, 4))).has(day) ? 'h' : 'w';
}
export const dayKind = (day: string, over: Record<string, DayKind>): DayKind => over[day] ?? autoKind(day);
/** 「12/12（土）」 */
export const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}（${WEEK[weekday(day)]}）`;

/** 要約に入れる、今日から n 日分の平日・休日 */
export function kindLines(day: string, over: Record<string, DayKind>, n = 8): string[] {
  const out: string[] = [];
  let d = day;
  for (let i = 0; i < n; i++, d = nextDay(d)) {
    const k = dayKind(d, over);
    out.push(`- ${d}（${WEEK[weekday(d)]}）：${KIND_NAME[k]}（上限 ${fmtMins(DAY_CAP[k])}）${over[d] ? '（本人が選んだ）' : ''}`);
  }
  return out;
}

/** 選んだ日を足す・消す（自動と同じなら消す）。今日より前の日は捨てる */
export function setKind(over: Record<string, DayKind>, day: string, k: DayKind, today: string): Record<string, DayKind> {
  const next: Record<string, DayKind> = {};
  for (const [d, v] of Object.entries(over)) if (d >= today && d !== day) next[d] = v;
  if (k !== autoKind(day)) next[day] = k;
  return next;
}

/** 共テの回の名前「2019 本試 地理B」を、ボタンの大きい字「2019 本試」と小さい字「地理B」に分ける。形が違えばそのまま。 */
export function yearHead(e: string): [string, string] {
  const m = /^(\d{4}\s*\S+)\s+(.+)$/.exec(e.trim());
  return m ? [m[1], m[2]] : [e, ''];
}

/**
 * 「＋ 追加」の共テの科目を、共通テスト過去問演習ページの上の段と同じ教科にまとめる（本人の希望・2026-12-12「数学おしたら数一Aと２Bで選べるみたいなかんじで揃えて」）。
 * 教科の並び・科目の名前は演習ページ（kyotsu-kakomon の index.html の #cat・#subj、src/today.js の KY_CATS）と同じ。知らない科目は、その科目だけの教科として後ろに。
 */
export const KY_CATS: { c: string; n: string; subs: [string, string][] }[] = [
  { c: 'koku', n: '国語', subs: [['koku', '国語']] },
  { c: 'eng', n: '英語', subs: [['eigo', 'リーディング'], ['listen', 'リスニング']] },
  { c: 'math', n: '数学', subs: [['math1', '数学ⅠA'], ['math2', '数学ⅡBC']] },
  { c: 'sci', n: '理科', subs: [['phys', '物理'], ['chem', '化学'], ['bio', '生物']] },
  { c: 'soc', n: '社会', subs: [['chiri', '地理'], ['nihon', '日本史'], ['rinri', '倫理'], ['seikei', '政経']] },
  { c: 'info', n: '情報', subs: [['joho', '情報']] },
];
export type KyCat = { c: string; n: string; subs: { s: string; n: string }[] };
export function kyCatGroups(browse: { s: string; n: string }[]): KyCat[] {
  const has = new Map(browse.map((b) => [b.s, b]));
  const used = new Set<string>();
  const out: KyCat[] = [];
  for (const cat of KY_CATS) {
    const subs = cat.subs.filter(([s]) => has.has(s)).map(([s, n]) => (used.add(s), { s, n }));
    if (subs.length) out.push({ c: cat.c, n: cat.n, subs });
  }
  for (const b of has.values()) if (!used.has(b.s)) out.push({ c: 'x:' + b.s, n: b.n, subs: [{ s: b.s, n: b.n }] });
  return out;
}

/**
 * 共テの「年度から選ぶ」を、本試・追試ごとのまとまりに（本人の希望・2026-12-12「本試追試の並びにして」「科目名いらないから年度だけでいい」）。
 * 名前「2019 本試 地理B」を年度・試験・科目に分け、本試 → 追試 → それ以外（試作問題など、出てきた順）に並べる。各まとまりの中は元の順（新しい年度から）。
 * ボタンは年度だけ。同じまとまりに同じ年度が2つ以上あるときだけ、見分けるために科目名を sub に入れる。形が違う名前はその他のまとまりに名前ごと出す
 */
export type KyYearCell<T> = { it: T; year: string; sub: string };
export function kyYearGroups<T extends { e?: string; l: string }>(list: T[]): { tag: string; cells: KyYearCell<T>[] }[] {
  const groups = new Map<string, KyYearCell<T>[]>();
  for (const it of list) {
    const name = (it.e ?? it.l).trim();
    const m = /^(\d{4})\s*(\S+)(?:\s+(.+))?$/.exec(name);
    const tag = m ? m[2] : 'その他';
    const cell: KyYearCell<T> = m ? { it, year: m[1], sub: m[3] ?? '' } : { it, year: name, sub: '' };
    const g = groups.get(tag);
    if (g) g.push(cell);
    else groups.set(tag, [cell]);
  }
  const rank = (t: string) => (t === '本試' ? 0 : t === '追試' ? 1 : t === 'その他' ? 3 : 2);
  return [...groups]
    .map(([tag, cells]) => {
      const n = new Map<string, number>();
      for (const c of cells) n.set(c.year, (n.get(c.year) ?? 0) + 1);
      return { tag, cells: cells.map((c) => (tag !== 'その他' && (n.get(c.year) ?? 0) < 2 ? { ...c, sub: '' } : c)) };
    })
    .sort((a, b) => rank(a.tag) - rank(b.tag));
}

/**
 * 二次試験の「＋ 追加」の科目も、共テと同じく教科→科目の2段に（本人の希望・2026-12-12「二次試験のほうもそうして」）。
 * 科目名は過去問セットの科目（数学・物理・化学 など）そのまま。教科の並びは共テと同じ。知らない科目は、その科目だけの教科として後ろに
 */
export const NIJI_CATS: { c: string; n: string; subs: string[] }[] = [
  { c: 'koku', n: '国語', subs: ['国語'] },
  { c: 'eng', n: '英語', subs: ['英語'] },
  { c: 'math', n: '数学', subs: ['数学'] },
  { c: 'sci', n: '理科', subs: ['物理', '化学', '生物', '地学'] },
  { c: 'soc', n: '社会', subs: ['地理', '日本史', '世界史', '倫理', '政経'] },
];
export function nijiCatGroups(browse: { subj: string }[]): KyCat[] {
  const has = new Set(browse.map((b) => b.subj));
  const used = new Set<string>();
  const out: KyCat[] = [];
  for (const cat of NIJI_CATS) {
    const subs = cat.subs.filter((s) => has.has(s)).map((s) => (used.add(s), { s, n: s }));
    if (subs.length) out.push({ c: cat.c, n: cat.n, subs });
  }
  for (const s of has) if (!used.has(s)) out.push({ c: 'x:' + s, n: s, subs: [{ s, n: s }] });
  return out;
}

/* ── 共通テストの項目を勉強ホームでは1行にまとめる（本人の希望・2026-12-13「共通テストのノルマは共通テストの方で管理せん？」→「1行にまとめる」） ──
   ノルマ（時間に見合う大問数）と時間は共通テスト過去問演習の「今日やること（共通テスト）」で見る・入れる。
   保存の形（items の k:'kyotsu'）はそのままで、まとめるのは画面だけ（要約・写しは1つずつの行のまま）。 */

/** まとめた行の名前 */
export const KY_LINE_LABEL = '共通テスト';

/** 共通テストの行をまとめた中身：済みの数・全部の数・目安の合計（入れた時間）・いちばん前の順番 */
export function kyotsuLine(rows: { done: boolean; mins?: number; p?: number }[]): { done: number; total: number; allDone: boolean; mins?: number; p?: number; sub: string } {
  const done = rows.filter((r) => r.done).length;
  const total = rows.length;
  const m = rows.reduce((a, r) => a + (r.mins ?? 0), 0);
  const ps = rows.map((r) => r.p).filter((p): p is number => typeof p === 'number');
  return {
    done,
    total,
    allDone: total > 0 && done === total,
    mins: m > 0 ? m : undefined,
    p: ps.length ? Math.min(...ps) : undefined,
    sub: `${done}/${total} 済み ・ ノルマと時間は共通テスト過去問演習で`,
  };
}

/** 並べた行のうち、印の付いた行（共通テストの項目）を、最初の1つの位置で make が作る1行にまとめる。印の行がなければそのまま */
export function mergeRows<T>(rows: T[], isKy: (r: T) => boolean, make: (ky: T[]) => T): T[] {
  const ky = rows.filter(isKy);
  if (!ky.length) return rows;
  const out: T[] = [];
  let put = false;
  for (const r of rows) {
    if (!isKy(r)) out.push(r);
    else if (!put) {
      out.push(make(ky));
      put = true;
    }
  }
  return out;
}

/* ── Claudeの案に入れてよいもの（本人の希望・2026-12-15「一回触っちゃったらいらんやつもやってしまうことになるから、
   案として入れてもいいよって内容をあらかじめ選択しておく」。2026-12-16「今使ってない教材も入れていいよ。共通テストで一個括って、
   そんで科目追加していく」「その他のやつもテキストの名前登録してその内容メモして後でAIが決める時に参照できるように」）。docs/TODAY.md・docs/CLAUDE-OFFER.md ──
   users/{uid}/home/offer の allow（入れてよい教材のキー）・free（教材でない項目を入れてよいか）・texts（本人が登録した教材の名前とメモ）。
   一度も選んでいないうち（allow なし）は今までどおり、使ったことのある教材（と登録した教材）を全部入れる。
   一度選ぶと、✓ の付いたものだけ（まだ使っていない教材も選べる）。ここにない教材は、あとから使い始めたものも入れない。
   キーの付け方は毎朝の案作り（tools/claude-offer/core.mjs の materialKey・kyPickKey）と同じ。 */

/** 本人が登録した教材（問題集・参考書など）：n 名前・m メモ（進み方・範囲など。毎朝の Claude が読む） */
export type PickText = { n: string; m: string };
/**
 * 年度の範囲（本人の希望・2026-12-16「範囲指定もできるようにしたい年度だとか」）：k 範囲のキー（共テは「共テ 物理」、二次は「東大 物理」）・a〜b 年度。
 * 範囲のない科目は全部の年度
 */
export type PickYear = { k: string; a: number; b: number };
/** allow：入れてよい教材のキー（null は一度も選んでいない＝使ったことのある教材を全部）、free：教材でない項目を入れてよいか、texts：登録した教材、yr：年度の範囲 */
export type OfferPick = { allow: string[] | null; free: boolean; texts: PickText[]; yr: PickYear[] };
export const NO_PICK: OfferPick = { allow: null, free: true, texts: [], yr: [] };
export const YEAR_MAX = 60;
export const TEXT_MAX = 20;
export const TEXT_NAME_MAX = 40;
export const TEXT_MEMO_MAX = 300;

export function readTexts(raw: unknown): PickText[] {
  const out: PickText[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const n = isObj(x) && typeof x.n === 'string' ? norm(x.n).slice(0, TEXT_NAME_MAX) : '';
    if (!n || out.some((t) => t.n === n)) continue;
    out.push({ n, m: isObj(x) && typeof x.m === 'string' ? x.m.trim().slice(0, TEXT_MEMO_MAX) : '' });
    if (out.length === TEXT_MAX) break;
  }
  return out;
}

export function readYears(raw: unknown): PickYear[] {
  const out: PickYear[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!isObj(x) || typeof x.k !== 'string') continue;
    const k = norm(x.k).slice(0, 60);
    const a = Math.round(num(x.a));
    const b = Math.round(num(x.b));
    if (!k || a < 1900 || b > 2100 || a > b || out.some((r) => r.k === k)) continue;
    out.push({ k, a, b });
    if (out.length === YEAR_MAX) break;
  }
  return out;
}

/** users/{uid}/home/offer から読む */
export function readPick(raw: unknown): OfferPick {
  if (!isObj(raw)) return NO_PICK;
  const allow = Array.isArray(raw.allow) ? [...new Set(raw.allow.filter((s): s is string => typeof s === 'string' && !!s))] : null;
  return { allow, free: raw.free !== false, texts: readTexts(raw.texts), yr: readYears(raw.yr) };
}

/** 年度（4けた）と「本試・追試」を落とした名前（毎朝の案作りの offerKey と同じ。同じ教材とみなす） */
export function sameKey(t: string): string {
  return String(t)
    .replace(/\d{4}/g, ' ')
    .replace(/本試|追試/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+（/g, '（')
    .trim();
}

/** 共テの科目と解き方のキー：「共テ 物理（設問別）」「共テ 物理（通し）」「共テ 物理（解き直し）」 */
export const kyPickKey = (subject: string, tag: string) => `共テ ${subject}（${tag}）`;
const kyPickTag = (g: 'd' | 't' | 'r', unit: string) => (g === 't' ? '通し' : g === 'r' ? '解き直し' : unit === '大問' ? '大問別' : '設問別');

/**
 * 案の文から教材のキーを決めるための材料（decks 暗記カードの行の名前・bases 過去問セットの名前・ky 共テの回の名前 → キー・names 登録した教材と東大リスニング・
 * cells 過去問セットの名前 → 大学と科目（「東大 物理」。年度の範囲のキー））
 */
export type PickKeys = { decks: Set<string>; bases: string[]; ky: Map<string, string>; names: string[]; cells: Map<string, string[]> };

export function pickKeys(p: { decks: string[]; bases: string[]; sum: KyotsuSum | null; texts?: string[]; cells?: Map<string, string[]> }): PickKeys {
  const subj = new Map((p.sum?.subj ?? []).map((s) => [s.s, s]));
  const ky = new Map<string, string>();
  for (const it of p.sum?.items ?? []) {
    const sj = it.s ? subj.get(it.s) : undefined;
    ky.set(norm(it.l), sj && it.g ? kyPickKey(sj.n, kyPickTag(it.g, sj.u)) : sameKey(norm(it.l)));
  }
  const names = [...new Set([...(p.texts ?? []).map(norm), ...APPS.map((a) => a.label)])].filter(Boolean);
  return { decks: new Set(p.decks.map(norm)), bases: [...new Set(p.bases.map(norm))].filter(Boolean), ky, names, cells: p.cells ?? new Map() };
}

const compact = (t: string) => t.replace(/\s+/g, '');

/**
 * 案の文の教材のキー。暗記カードの行は名前そのまま、まちがいカードは「まちがいカード」、過去問セットの年度は年度を落とした名前、共テの回は科目と解き方。
 * 名前どおりでない文も、暗記カード・過去問セット・登録した教材・東大リスニングの名前が入っていればその教材。どれでもなければ null（教材でない項目）
 */
export function pickKeyOf(t: string, km: PickKeys): string | null {
  const s = norm(t);
  if (!s) return null;
  if (km.decks.has(s)) return s;
  const k = km.ky.get(s);
  if (k) return k;
  if (KY_LABEL.test(s)) return sameKey(s);
  const y = s.match(/^(.*\S)\s+\d{4}$/);
  if (y && km.bases.some((b) => y[1] === b || y[1].startsWith(b + ' '))) return y[1];
  const c = compact(s);
  if (c.includes('まちがいカード')) return 'まちがいカード';
  let best: string | null = null;
  for (const l of [...km.decks, ...km.bases, ...km.names]) {
    const lc = compact(l);
    if (lc.length >= 3 && c.includes(lc) && (!best || lc.length > compact(best).length)) best = l;
  }
  return best;
}

/** その教材（null は教材でない項目）を案に入れてよいか。大学が複数の過去問セットの名前だけのときは、どれかの大学を入れていればよい */
export function pickAllows(pick: OfferPick, key: string | null, bases: string[] = []): boolean {
  if (key === null) return pick.free;
  if (!pick.allow) return true;
  if (pick.allow.includes(key)) return true;
  return bases.includes(key) && pick.allow.some((a) => a.startsWith(key + ' '));
}

/** 文の中の年度（4けたの西暦。なければ null） */
export function yearOf(t: string): number | null {
  const m = String(t).match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/);
  return m ? Number(m[1]) : null;
}

/** 教材のキーの年度の範囲のキー：共テは科目（「共テ 物理」）、過去問セットは大学と科目（「東大 物理」。大学が複数のセットの名前だけのときはそのどれも） */
export function rangeKeys(key: string | null, km: PickKeys): string[] {
  if (!key) return [];
  if (key.startsWith('共テ ')) return [key.replace(/（[^（）]*）$/, '')];
  return km.cells.get(key) ?? [key];
}

/** 案の文の年度が、本人が決めた年度の範囲に入っているか（年度のない文・範囲を決めていない科目は入っている） */
export function pickInRange(pick: OfferPick, key: string | null, t: string, km: PickKeys): boolean {
  if (!pick.yr.length) return true;
  const y = yearOf(t);
  if (y === null) return true;
  const ks = rangeKeys(key, km);
  if (!ks.length) return true;
  return ks.some((k) => {
    const r = pick.yr.find((x) => x.k === k);
    return !r || (y >= r.a && y <= r.b);
  });
}

/** 並べる1つ：key 教材のキー、label 見せる名前、used 使ったことがある（一度も選んでいないうちは、使ったことのあるものだけが ✓） */
export type PickItem = { key: string; label: string; used: boolean };
/** 「Claudeの案に入れてよいもの」に並べるもの（まだ使っていない教材も） */
export type PickChoices = {
  /** 共テの科目（共通テスト側のまとめの科目すべて）。cells は解き方（設問別か大問別・通し・解き直し）、years は回のある年度（古い順） */
  ky: { s: string; n: string; used: boolean; cells: PickItem[]; years: number[] }[];
  /** 過去問セットの大学と科目（表のます）。items はそのますの過去問セットの名前、years はセットに入っている年度（古い順） */
  niji: { u: string; s: string; items: PickItem[]; years: number[] }[];
  /** 暗記カード（ページごと）・まちがいカード・東大リスニング */
  cards: { group: string; items: PickItem[] }[];
};

/**
 * sum は共通テスト側のまとめ（科目すべての一覧 subj と、回 items）。decks は暗記カードのデッキ（一度も解いていないものも）、
 * niji は過去問セットと大学の名前（kakoPickNames）と解いた記録があるか
 */
export function pickChoices(p: {
  sum: KyotsuSum | null;
  decks: { group: string; label: string; used: boolean }[];
  machigai: { used: boolean } | null;
  niji: KakoPickName[];
}): PickChoices {
  const ky: PickChoices['ky'] = [];
  for (const sj of p.sum?.subj ?? []) {
    const mine = (p.sum?.items ?? []).filter((it) => it.s === sj.s);
    const used = mine.some((it) => it.c || (it.w ?? 0) > 0 || it.t > 0 || it.g === 'r');
    const gs = (['d', 't', 'r'] as const).filter((g) => g === 'r' || mine.some((it) => it.g === g));
    const years = [...new Set(mine.filter((it) => it.g !== 'r' && (it.y ?? 0) > 0).map((it) => it.y as number))].sort((a, b) => a - b);
    ky.push({ s: sj.s, n: sj.n, used, cells: gs.map((g) => ({ key: kyPickKey(sj.n, kyPickTag(g, sj.u)), label: kyPickTag(g, sj.u), used })), years });
  }
  const cards: PickChoices['cards'] = [];
  for (const d of p.decks) {
    let g = cards.find((x) => x.group === d.group);
    if (!g) cards.push((g = { group: d.group, items: [] }));
    if (!g.items.some((x) => x.key === d.label)) g.items.push({ key: d.label, label: d.label, used: d.used });
  }
  const other: PickItem[] = [];
  if (p.machigai) other.push({ key: 'まちがいカード', label: 'まちがいカード', used: p.machigai.used });
  // 東大リスニングは記録を数えないので、今までどおり（教材でない項目と同じく）入れてよい扱い
  for (const a of APPS) other.push({ key: a.label, label: a.label, used: true });
  cards.push({ group: 'そのほかの教材', items: other });
  const niji: PickChoices['niji'] = [];
  for (const x of p.niji) {
    let c = niji.find((y) => y.u === x.u && y.s === x.s);
    if (!c) niji.push((c = { u: x.u, s: x.s, items: [], years: [] }));
    const have = c.items.find((y) => y.key === x.name);
    if (have) have.used ||= x.used;
    else c.items.push({ key: x.name, label: x.name, used: x.used });
    c.years = [...new Set([...c.years, ...x.years])].sort((a, b) => a - b);
  }
  return { ky, niji, cards };
}

/** 使ったことのある教材のキー（一度も選んでいないうちに ✓ が付いているもの）。登録した教材も入れる */
export const usedPickKeys = (c: PickChoices, texts: PickText[] = []): string[] => [
  ...c.ky.flatMap((s) => s.cells.filter((x) => x.used).map((x) => x.key)),
  ...c.niji.flatMap((x) => x.items.filter((y) => y.used).map((y) => y.key)),
  ...c.cards.flatMap((g) => g.items.filter((x) => x.used).map((x) => x.key)),
  ...texts.map((t) => t.n),
];

/** ✓ が付いているか（一度も選んでいなければ、使ったことのあるものと登録した教材） */
export const pickOn = (pick: OfferPick, used: string[], key: string) => (pick.allow ?? used).includes(key);

/**
 * いくつかのキーをまとめて入れる・外したあとの allow。まだ一度も選んでいなければ、使ったことのあるものを全部入れた状態から始める
 * （並べていないキー＝今は並んでいない教材の前の選びはそのまま残す）
 */
export function setPick(pick: OfferPick, used: string[], keys: string[], on: boolean): string[] {
  const cur = pick.allow ?? used;
  return on ? [...cur, ...keys.filter((k) => !cur.includes(k))] : cur.filter((k) => !keys.includes(k));
}

/** 1つ切り替えたあとの allow */
export const togglePick = (pick: OfferPick, used: string[], key: string): string[] => setPick(pick, used, [key], !pickOn(pick, used, key));

/** 過去問セットの名前（年度を落とした名前。毎朝の案作りの bases と同じ。解いていないセットも） */
export const setBases = (sets: KSet[]): string[] => [...new Set(sets.map((s) => setBase(s.name)))];

/** 過去問セットの名前（kakoLabel の年度なし）と、その大学・科目（表のます）・解いた記録があるか・入っている年度 */
export type KakoPickName = { name: string; u: string; s: string; used: boolean; years: number[] };

/** セットと大学の名前（kakoLabel の年度なし。「東大 物理」、大学が複数のセットは「セット 大学」）。案の過去問セットのキーと同じ */
export function kakoPickNames(sets: KSet[], byId: Map<string, Item>): KakoPickName[] {
  const out: KakoPickName[] = [];
  for (const set of sets) {
    const us = new Map<string, { used: boolean; s: string; years: Set<number> }>();
    for (const id of set.ids) {
      const it = byId.get(id);
      if (!it || !inTable(set, it)) continue;
      const cur = us.get(it.u) ?? { used: false, s: it.s || set.cond.s, years: new Set<number>() };
      cur.used ||= (set.rec[id] ?? []).length > 0;
      cur.years.add(it.y);
      us.set(it.u, cur);
    }
    for (const [u, x] of us) {
      const name = kakoLabel(set, byId, u, 0).replace(/\s*0$/, '');
      const have = out.find((y) => y.name === name && y.u === u && y.s === x.s);
      if (have) {
        have.used ||= x.used;
        have.years = [...new Set([...have.years, ...x.years])].sort((a, b) => a - b);
      } else out.push({ name, u, s: x.s, used: x.used, years: [...x.years].sort((a, b) => a - b) });
    }
  }
  return out;
}

/** 過去問セットの年度が、本人が決めた年度の範囲に入っているか（kakoCandidates の yearOk） */
export const kakoYearOk = (pick: OfferPick, km: PickKeys, byId: Map<string, Item>) => (set: KSet, u: string, y: number) =>
  pickInRange(pick, kakoLabel(set, byId, u, 0).replace(/\s*0$/, ''), String(y), km);

/** 二次試験の表の大学と科目の並び（羅針盤の順。ないものはあとに出てきた順） */
const NIJI_UNIVS = ['東大', '京大', '阪大', '名大', '東北大', '東工大', '北大', '九大'];
const NIJI_SUBJS = ['数学', '物理', '化学', '生物', '英語'];
const byOrder = (order: string[]) => (a: string, b: string) => (order.includes(a) ? order.indexOf(a) : 99) - (order.includes(b) ? order.indexOf(b) : 99);
/** 二次試験の表：行（大学）と列（科目） */
export function nijiTable(niji: PickChoices['niji']): { univs: string[]; subjs: string[] } {
  return { univs: [...new Set(niji.map((c) => c.u))].sort(byOrder(NIJI_UNIVS)), subjs: [...new Set(niji.map((c) => c.s))].sort(byOrder(NIJI_SUBJS)) };
}

/** 年度の範囲を変えたあとの yr（全部の年度にしたら消す） */
export function setYears(pick: OfferPick, k: string, a: number, b: number, years: number[]): PickYear[] {
  const rest = pick.yr.filter((r) => r.k !== k);
  if (!years.length) return rest;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo <= years[0] && hi >= years[years.length - 1] ? rest : [...rest, { k, a: lo, b: hi }];
}

/** 過去問セットの名前 → 大学と科目（年度の範囲のキー）。毎朝の案作りの kakoCells と同じ付け方 */
export function kakoCells(names: KakoPickName[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const x of names) {
    const k = `${x.u} ${x.s}`;
    const cur = m.get(x.name) ?? [];
    if (!cur.includes(k)) m.set(x.name, [...cur, k]);
  }
  return m;
}
