/*
 * 今日やることの「共通テスト」の決まり（勉強ホームと共通テスト過去問演習で同じファイル。一字一句同じ）。
 *   勉強ホーム（anki-cards）       … src/today/kyotsuCore.ts（src/today/logic.ts から使う）
 *   共通テスト過去問演習（kyotsu-kakomon） … src/kyotsu-core.ts（src/today.js から使う）
 * 前は両方のサイトに同じ決まりを写して持っていた（2026-12-29 コードの共通化）。片方を変えたら、もう片方にもそのまま写し、
 * 両方の tests/shared-copies の kyotsuCoreSha256 を直す。
 *
 * ここは画面にも保存にも触らない。読むのは次の2つだけ：
 *   - 共通テスト側が書く進み具合のまとめ（users/{uid}/kakomon_home/sum。過去問演習の src/home-sum.js の buildHomeSum が作る）
 *   - 毎朝の Claude の案（users/{uid}/inbox/{合言葉}）
 * 学習日（朝4時区切り・日本時間）は src/lib/dates.ts（過去問演習は src/dates.ts。これも同じファイル）。
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const norm = (t: string) => String(t).replace(/\s+/g, ' ').trim();

/** 自由に書く項目・案の1行の長さの上限 */
export const FREE_MAX = 60;
/** 1つの項目に入れられる時間（分）の上限 */
export const MINS_MAX = 480;
export function cleanMins(v: unknown): number | undefined {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN;
  return n > 0 ? Math.min(n, MINS_MAX) : undefined;
}

/** 分を「1時間30分」「45分」「2時間」のように */
export function fmtMins(n: number): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (!h) return `${m}分`;
  return m ? `${h}時間${m}分` : `${h}時間`;
}

/** 自由に書く項目の id */
export function newEntryId(now = Date.now()): string {
  return 'f' + now.toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ── 共通テスト側のまとめ（kakomon_home/sum） ── */

/** 大問ごと：n 番号・m 目安の分・w いつか解いた・t 今日解いた */
export type KyDai = { n: number; m: number; w: boolean; t: boolean };
/**
 * まとめの項目。c は候補（次の回・今日の解き直し）かどうか。
 * s 科目のコード・g 解き方（d 設問別か大問別・t 通し・r 解き直し）・y 年度・e 回の名前（「2024 本試」など）・w 0 まだ・1 途中・2 解いた。
 * これらは科目と年度から選ぶための一覧（共通テスト側の cat）から付く
 */
export type KyotsuItem = { k: string; l: string; u: string; n: number; t: number; c: boolean; ds?: KyDai[]; s?: string; g?: 'd' | 't' | 'r'; y?: number; e?: string; w?: number };
/** subj：科目（一覧の順）。s 科目のコード・n 名前・u 設問別か大問別の単位 */
export type KySubj = { s: string; n: string; u: string };
export type KyotsuSum = { day: string; items: KyotsuItem[]; subj: KySubj[] };
/** 今日のリストの共通テストの項目（users/{uid}/today/{学習日} の items。key は d:回のid・t:回のid・r:科目のコード） */
export type KyotsuEntry = { id: string; k: 'kyotsu'; key: string; label: string; u: string; n: number; mins?: number };

/** 今日の解き直し（共通テスト側のキーが r: で始まる。名前は「共テ 科目（解き直し）」）。ds の n は問の順の番号 */
export const isKyRedo = (key: string) => String(key).startsWith('r:');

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
  for (const p of String(t).split(',')) {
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

/** 候補：科目と解き方ごとの次の回（共通テスト側で決めたもの）。haveIds はその日のリストの項目の id。すでにリストにある回は出さない */
export function kyotsuCandidates(sum: KyotsuSum | null, haveIds: readonly string[]): KyotsuItem[] {
  if (!sum) return [];
  const have = new Set(haveIds);
  return sum.items.filter((it) => it.c && !have.has(kyotsuId(it.k)));
}

/** 「＋ 追加」の共通テスト：科目ごとに、今日の解き直し・次の回（おすすめ）と、解き方ごとの全部の回（新しい年度から）。すでにリストにある回にも印を付ける */
export type KyBrowse = { s: string; n: string; pick: KyotsuItem[]; modes: { g: 'd' | 't'; tag: string; list: (KyotsuItem & { have: boolean })[] }[] };
export function kyotsuBrowse(sum: KyotsuSum | null, haveIds: readonly string[]): KyBrowse[] {
  if (!sum) return [];
  const have = new Set(haveIds);
  const cands = kyotsuCandidates(sum, haveIds);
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

/** 項目の形のうち、進みの計算に使うところ（今日のリストの項目でも、案の行から作った仮の項目でもよい） */
export type KyotsuKey = { key: string; n: number; mins?: number };

/** 今日解いた数 / 全体の数。まとめの日付が今日（学習日）でなければ、今日はまだ0 */
export function kyotsuProgress(sum: KyotsuSum | null, e: KyotsuKey, day: string): { done: number; total: number } {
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
 * そうでなければ今までどおり、回の全部を今日解いたら済み。ds は大問ごと（今日の印は、まとめの日付が今日のときだけ）
 */
export function kyotsuState(
  sum: KyotsuSum | null,
  e: KyotsuKey,
  day: string,
): { plan: number[] | null; need: number; done: number; isDone: boolean; total: number; noDs: boolean; ds: KyDai[] | null } {
  const it = sum?.items.find((x) => x.k === e.key);
  const ds = it?.ds?.map((d) => ({ ...d, t: sum?.day === day && d.t })) ?? null;
  if (e.mins && ds) {
    const plan = kyotsuPlan(ds, e.mins);
    const doneN = ds.filter((d) => d.t).length;
    return { plan, need: plan.length, done: Math.min(doneN, plan.length), isDone: doneN >= plan.length, total: ds.length, noDs: false, ds };
  }
  const p = kyotsuProgress(sum, e, day);
  return { plan: null, need: p.total, done: p.done, isDone: p.total > 0 && p.done >= p.total, total: p.total, noDs: !ds, ds };
}

/** 共通テストの回・解き直しの名前の形（共通テスト側の src/home-sum.js が付ける「共テ … （設問別・大問別・通し・解き直し）」） */
export const KY_LABEL = /^共テ .+（(設問別|大問別|通し|解き直し)）$/;

/** 案の文が共通テストの回の名前（「共テ 物理 2020 本試（設問別）」など）と同じなら、その回 */
export function matchKyotsu(t: string, sum: KyotsuSum | null): KyotsuItem | null {
  const want = norm(t);
  return sum?.items.find((it) => norm(it.l) === want) ?? null;
}

/**
 * 解き直しの案を自由な文で書いたとき（「共テ地理の解き直し（今日の76問…）」など）、科目が1つに決まればその科目の解き直し。
 * 科目名の区切り（，・）ごとの頭の2文字が文に入っている解き直しが、ちょうど1つのときだけ（「国語・物理」のように2つなら決めない）
 */
export function matchKyRedo(t: string, sum: KyotsuSum | null): KyotsuItem | null {
  const s = String(t).trim();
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
  const s = String(t).trim();
  return !!matchKyotsu(s, sum) || KY_LABEL.test(s) || (/^共テ/.test(s) && /解き直し|復習/.test(s));
}

/** 時間に見合うノルマの文（回は「第1〜3問（3大問）」、解き直しは「3問」）。まとめに大問ごとの記録がなければ null */
export function kyQuota(sum: KyotsuSum | null, it: KyotsuItem, mins: number, day: string): string | null {
  const st = kyotsuState(sum, { ...kyotsuEntry(it), mins }, day);
  if (!st.plan) return null;
  return isKyRedo(it.k) ? `${st.need}${it.u}` : `${daiText(st.plan)}（${st.need}大問）`;
}

/* ── 「＋ 追加」の科目と年度の並び ── */

/** 共テの回の名前「2019 本試 地理B」を、ボタンの大きい字「2019 本試」と小さい字「地理B」に分ける。形が違えばそのまま。 */
export function yearHead(e: string): [string, string] {
  const m = /^(\d{4}\s*\S+)\s+(.+)$/.exec(String(e).trim());
  return m ? [m[1], m[2]] : [String(e), ''];
}

/**
 * 「＋ 追加」の共テの科目を、共通テスト過去問演習ページの上の段と同じ教科にまとめる（本人の希望・2026-12-12「数学おしたら数一Aと２Bで選べるみたいなかんじで揃えて」）。
 * 教科の並び・科目の名前は演習ページ（kyotsu-kakomon の index.html の #cat・#subj）と同じ。知らない科目は、その科目だけの教科として後ろに。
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
  const has = new Map((Array.isArray(browse) ? browse : []).map((b) => [b.s, b]));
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
 * ボタンは年度だけ。同じまとまりに同じ年度が2つ以上あるときだけ、見分けるために科目名を sub に入れる。形が違う名前はその他のまとまりに名前ごと出す。
 * i は元の list の番号（押したときに list[i] を足すため）
 */
export type KyYearCell<T> = { it: T; i: number; year: string; sub: string };
export function kyYearGroups<T extends { e?: string; l: string }>(list: T[]): { tag: string; cells: KyYearCell<T>[] }[] {
  const groups = new Map<string, KyYearCell<T>[]>();
  (Array.isArray(list) ? list : []).forEach((it, i) => {
    const name = String(it.e ?? it.l).trim();
    const m = /^(\d{4})\s*(\S+)(?:\s+(.+))?$/.exec(name);
    const tag = m ? m[2] : 'その他';
    const cell: KyYearCell<T> = m ? { it, i, year: m[1], sub: m[3] ?? '' } : { it, i, year: name, sub: '' };
    const g = groups.get(tag);
    if (g) g.push(cell);
    else groups.set(tag, [cell]);
  });
  const rank = (t: string) => (t === '本試' ? 0 : t === '追試' ? 1 : t === 'その他' ? 3 : 2);
  return [...groups]
    .map(([tag, cells]) => {
      const n = new Map<string, number>();
      for (const c of cells) n.set(c.year, (n.get(c.year) ?? 0) + 1);
      return { tag, cells: cells.map((c) => (tag !== 'その他' && (n.get(c.year) ?? 0) < 2 ? { ...c, sub: '' } : c)) };
    })
    .sort((a, b) => rank(a.tag) - rank(b.tag));
}

/* ── 毎朝の Claude の案（users/{uid}/inbox/{合言葉}。docs/TODAY.md） ── */

/** 案は1日に8つまで、1つ60字まで（firestore.rules の inbox と合わせる） */
export const OFFER_MAX = 8;

/** items は優先度の高い順。mins は items と同じ並びの目安の分（ないものは null。古い形の案は mins なし） */
export type Offer = { day: string; items: string[]; mins: (number | null)[]; note: string };
/** 案への返事（その日のリストの off）：sig 答えた案の中身・took ○にした案・no ×にした案・skip 全部×・fix 案の全部に答えた */
export type OfferState = { sig: string; took: string[]; no: string[]; skip: boolean; fix: boolean };

/** users/{uid}/inbox/{合言葉} を読む。ログインなしで書ける場所なので、形が違うところは捨てる */
export function readOffer(raw: unknown): Offer | null {
  if (!isObj(raw) || typeof raw.day !== 'string' || !Array.isArray(raw.items)) return null;
  const rawMins = Array.isArray(raw.mins) ? raw.mins : [];
  const items: string[] = [];
  const mins: (number | null)[] = [];
  raw.items.forEach((t, i) => {
    if (typeof t !== 'string' || items.length >= OFFER_MAX) return;
    const s = norm(t).slice(0, FREE_MAX);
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
