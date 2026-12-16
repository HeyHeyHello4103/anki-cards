// 毎朝の「Claudeの案」をサーバー側で作るときの、通信をしない部分（docs/CLAUDE-OFFER.md）。
// tools/claude-offer/run.mjs が使い、tests/claude-offer.test.ts で確かめる。

/** 1日の区切りは朝4時、日本時間（src/lib/dates.ts と同じ考え方）。サーバーは UTC で動くので時差を足す */
export function studyDay(now) {
  return new Date(now + (9 - 4) * 3_600_000).toISOString().slice(0, 10);
}

/** YYYY-MM-DD の n 日後 */
export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** トークンを数える区切り。month＝学習日の月ごと（2026-12）、total＝区切らずに合計 */
export function periodKey(mode, day) {
  return mode === 'total' ? 'total' : day.slice(0, 7);
}

/* ── Firestore の REST の値 ⇄ ふつうの値 ── */

export function fromValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields);
  return null;
}

export function fromFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields ?? {})) out[k] = fromValue(v);
  return out;
}

export function toValue(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  return { mapValue: { fields: toFields(x) } };
}

export function toFields(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = toValue(v);
  return out;
}

/* ── だれに作るか ── */

/** 合言葉は firestore.rules の inbox・digest と同じく24字以上の英数字 */
export function validCode(c) {
  return typeof c === 'string' && /^[a-z0-9]{24,60}$/.test(c);
}

/** 新しい合言葉（勉強ホームの newOfferCode と同じく、推測されない長さの英小文字と数字）。rand は 0〜255 の数の並びを返す */
export function newCode(rand) {
  return Array.from(rand(24), (b) => (b % 36).toString(36)).join('') + Date.now().toString(36);
}

/**
 * 「毎朝自動で受け取る」。2026-12-12 からオンが初めの値（本人の希望「前日ログインしてる人全員に配布されるように」）。
 * 本人がオフにした（auto: false）ときだけ作らない
 */
export function wantsOffer(offer) {
  return !(offer && offer.auto === false);
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * いちばん新しく使った学習日。marks は { at?: 時刻(ms), day?: 'YYYY-MM-DD' } の並び（どの文書にも付いている印）。
 * at があれば日本時間の朝4時区切りの学習日に直し、なければ day をそのまま使う。なければ ''
 */
export function lastActive(marks) {
  let best = '';
  for (const m of marks) {
    if (!m) continue;
    const d = Number.isFinite(m.at) && m.at > 0 ? studyDay(m.at) : typeof m.day === 'string' && DAY_RE.test(m.day) ? m.day : '';
    if (d > best) best = d;
  }
  return best;
}

/** 前の学習日（朝4時区切り）か今日に使った人（＝前の日にログインした人）か */
export function usedSince(last, today) {
  return !!last && last >= addDays(today, -1);
}

/** 要約の文（勉強ホームの home.text と共通テスト過去問演習の kyotsu.md）。名前・メール・uid は入れない。なければ '' */
export function digestText(digest) {
  if (!digest) return '';
  const parts = [];
  const home = digest.home;
  const kyotsu = digest.kyotsu;
  if (home && typeof home.text === 'string' && home.text.trim()) {
    parts.push(`## 勉強ホームの要約（${home.day ?? '日付不明'} に書かれたもの）\n\n${home.text.trim()}`);
  }
  if (kyotsu && typeof kyotsu.md === 'string' && kyotsu.md.trim()) {
    parts.push(`## 共通テスト過去問演習の学習記録（${kyotsu.day ?? '日付不明'} に書かれたもの）\n\n${kyotsu.md.trim()}`);
  }
  return parts.join('\n\n');
}

/* ── 記録から数えること（2026-12-12〜。本人の希望：共テを積極的に進めている人には共テ中心、やっている単語帳は入れる、履歴に一度も出ない教材は入れない） ── */

/** 暗記カードのページ（docs/TODAY.md の CARD_SOURCES と同じ）。行の名前は勉強ホームの cardRows と同じ付け方 */
export const CARD_SRC = [
  { src: 'wabun', short: '和文英訳' },
  { src: 'kobun330', short: '古文単語330', own: ['精選漢文'] },
  { src: 'chiri', short: '地理' },
];
/** 名前に教材名（own は古漢系暗記カードの精選漢文。勉強ホームの src/today/logic.ts の OWN_NAMES と同じ）が入っていれば頭に付けない */
export const deckLabel = (short, n, own = []) => (n.includes(short) || own.some((s) => n.includes(s)) ? n : `${short} ${n}`);

/** 過去問セットの名前から後ろの年度を落とす（勉強ホームの src/today/logic.ts の setBase と同じ） */
export function setBase(name) {
  return name.replace(/\s*\d{4}(\s*[–〜~-]\s*\d{4})?\s*$/, '').trim() || name;
}

const parseJson = (s) => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};

/**
 * 直近 days 日（今日を含む）の共通テスト過去問演習の記録。
 * qDocs は users/{uid}/kakomon_q の各文書（{ 設問id: JSON の文字列（hist: [{ d }]） }）、
 * tDocs は users/{uid}/kakomon_t の各文書（{ 結果id: JSON の文字列（at・dais） }）。共通テスト側の日付は暦の日付
 */
export function kyActivity(qDocs, tDocs, today, days = 7) {
  const since = addDays(today, -(days - 1));
  const on = new Set();
  let q = 0;
  let dai = 0;
  for (const d of qDocs) {
    for (const s of Object.values(d ?? {})) {
      const r = typeof s === 'string' ? parseJson(s) : null;
      for (const h of Array.isArray(r?.hist) ? r.hist : []) {
        if (typeof h?.d === 'string' && h.d >= since && h.d <= today) {
          q++;
          on.add(h.d);
        }
      }
    }
  }
  for (const d of tDocs) {
    for (const s of Object.values(d ?? {})) {
      const a = typeof s === 'string' ? parseJson(s) : null;
      if (a && typeof a.at === 'string' && a.at >= since && a.at <= today) {
        dai += Array.isArray(a.dais) ? a.dais.length : 0;
        on.add(a.at);
      }
    }
  }
  return { days: on.size, q, dai };
}

/** 共テを積極的に進めている：直近7日のうち2日以上か、30問以上（通しの大問は1つを5問と数える） */
export function kyFocus(a) {
  return a.days >= 2 || a.q + a.dai * 5 >= 30;
}

/**
 * この人が使ったことのある教材。reports は { wabun|kobun330|chiri: 各ページの today（{ day, at, decks: { キー: { n, left, last } } }） }、
 * mcard は users/{uid}/mcard/main、ksum は users/{uid}/kakomon_home/sum、sets は users/{uid}/kakoset の各文書。
 * never は一度も解いていない暗記カードの行の名前（案に出たら落とす）
 */
export function usedMaterials({ reports = {}, mcard = null, ksum = null, sets = [], kyEver = null }, today, now) {
  const decks = [];
  const never = [];
  for (const { src, short, own } of CARD_SRC) {
    const r = reports[src];
    if (!r || !r.decks || typeof r.decks !== 'object') continue;
    const fresh = Number.isFinite(r.at) && studyDay(r.at) === today;
    for (const d of Object.values(r.decks)) {
      if (!d || typeof d.n !== 'string') continue;
      const label = deckLabel(short, d.n, own);
      if (!(Number(d.last) > 0)) {
        never.push(label);
        continue;
      }
      decks.push({ label, last: Number(d.last), lastDay: studyDay(Number(d.last)), left: fresh && Number.isFinite(d.left) ? d.left : null });
    }
  }
  decks.sort((a, b) => b.last - a.last);
  let machigai = null;
  const cards = mcard && mcard.cards && typeof mcard.cards === 'object' ? Object.values(mcard.cards).filter((c) => c && !c.bad) : [];
  const lr = Math.max(0, ...cards.map((c) => Number(c.s?.lr) || 0));
  if (lr > 0) machigai = { lastDay: studyDay(lr), left: cards.filter((c) => !c.s || Number(c.s.due) <= now).length };
  const ky = [];
  for (const sj of Array.isArray(ksum?.cat) ? ksum.cat : []) {
    const ex = Array.isArray(sj?.ex) ? sj.ex : [];
    const done = ex.filter((x) => x?.w === 2).length;
    const part = ex.filter((x) => x?.w === 1).length;
    if (done + part > 0) ky.push({ n: String(sj.n ?? ''), done, part, total: ex.length });
  }
  const kyCands = (Array.isArray(ksum?.items) ? ksum.items : []).filter((it) => it && it.c && typeof it.l === 'string').map((it) => it.l);
  const tried = [];
  for (const s of sets) {
    if (!s || typeof s.name !== 'string') continue;
    const rec = s.rec && typeof s.rec === 'object' ? Object.values(s.rec).filter((a) => Array.isArray(a) && a.length) : [];
    if (!rec.length) continue;
    const last = rec.flat().reduce((m, a) => (typeof a?.d === 'string' && a.d > m ? a.d : m), '');
    tried.push({ base: setBase(s.name), n: rec.length, last });
  }
  // 共テの記録そのもの（kyActivity をこれまでの全部で数えたもの）。共テ側のまとめ（cat）が古い・ないときも、記録があれば使った教材に入れる
  const kyRec = kyEver && kyEver.q + kyEver.dai > 0 ? { q: kyEver.q, dai: kyEver.dai } : null;
  return { decks, never, machigai, ky, kyCands, kyRec, sets: tried };
}

/**
 * 要約の「「＋ 追加」に出ている候補」から、一度も解いていない過去問セットの候補（古い勉強ホームが書いた要約のため）と、
 * 今日は出さない教材（block。offerKey のキー）の候補を外す
 */
export function dropUntriedKako(text, bases, block = []) {
  const out = [];
  const blocked = new Set(block);
  let inCands = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) inCands = line.includes('「＋ 追加」に出ている候補');
    else if (!line.trim()) inCands = false;
    else if (inCands && line.startsWith('- ') && line !== '- なし') {
      const t = line.slice(2);
      if (blocked.has(offerKey(t))) continue;
      if (!t.startsWith('共テ ') && !bases.some((b) => t.startsWith(b + ' '))) continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

const fmtM = (n) => (n >= 60 ? `${Math.floor(n / 60)}時間${n % 60 ? `${n % 60}分` : ''}` : `${n}分`);
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

/** 本人が書いた要望（長期の目標など。勉強ホームの「＋ AI案の要望」）の見出し（勉強ホームの homeDigest と同じ） */
export const GOAL_HEAD = '# 本人が書いた要望（長期の目標・仕上げたいこと・案への希望）';

/**
 * 要約がまだない人（宛先を作っていなかった人）の分を、サーバーが記録から作る。
 * goal は要望（長期の目標など）、kinds は本人が選んだ平日・休日（users/{uid}/home/days の k）、snap は前の学習日の今日やることの写し、ksum は共テの候補
 */
export function fallbackDigest({ today, goal = '', kinds = {}, snap = null, ksum = null }) {
  const out = ['## 勉強ホームの要約（まだ書かれていないので、サーバーが記録から作ったもの）', ''];
  if (typeof goal === 'string' && goal.trim()) out.push(GOAL_HEAD, '', goal.trim().slice(0, 1000), '');
  const w = new Date(`${today}T00:00:00Z`).getUTCDay();
  const k = kinds && (kinds[today] === 'w' || kinds[today] === 'h') ? kinds[today] : w === 0 || w === 6 ? 'h' : 'w';
  out.push('# 平日と休日', '', `- ${today}（${WEEK[w]}）：${k === 'h' ? '休日' : '平日'}（上限 ${fmtM(DAY_CAP[k])}）`, '');
  if (snap && Array.isArray(snap.rows) && snap.rows.length) {
    out.push(`# 前の日（${snap.day}）の今日やること（[x] は済み）`, '');
    for (const r of snap.rows) if (r && typeof r.l === 'string') out.push(`- [${r.d ? 'x' : ' '}] ${r.l}${Number(r.m) > 0 ? `（目安 ${fmtM(Number(r.m))}）` : ''}`);
    out.push('');
  }
  out.push('## 「＋ 追加」に出ている候補（この名前のまま書くと、自動で済みが付く項目になります。「共テ」で始まる共通テスト過去問の回と解き直しは items ではなく kyotsu に書きます）');
  const cands = (Array.isArray(ksum?.items) ? ksum.items : []).filter((it) => it && it.c && typeof it.l === 'string').map((it) => it.l);
  if (cands.length) for (const c of cands) out.push(`- ${c}`);
  else out.push('- なし');
  return out.join('\n');
}

/** Claude に渡す「記録から数えたこと」。act は kyActivity、m は usedMaterials */
export function factsText(act, m) {
  const focus = kyFocus(act);
  const NEW = '（まだ使っていない。本人が入れてよいと選んだ）';
  const out = [
    '## 記録から数えたこと（サーバーが付け足したもの）',
    '',
    `- 直近7日の共通テスト過去問演習：${act.days}日、設問 ${act.q}問、通し ${act.dai}大問`,
    `- 方針：${focus ? '共通テスト中心（共通テスト過去問演習を積極的に進めている）' : '記録に合わせる（共通テスト中心にはしない）'}`,
    '',
    '## この人が使ったことのある教材（本人が入れてよいと選んだ、まだ使っていない教材も含む。案に入れる教材はこの中からだけ。ここにない単語帳・暗記カードのデッキ・問題集・過去問セットは入れない）',
    '',
  ];
  const n0 = out.length;
  for (const d of m.decks) out.push(d.fresh ? `- 暗記カード：${d.label}${NEW}` : `- 暗記カード：${d.label}（最後に解いた日 ${d.lastDay}${d.left === null ? '' : `、今日の残り ${d.left}枚`}）`);
  if (m.machigai) out.push(`- まちがいカード（最後に解いた日 ${m.machigai.lastDay}、今日の復習 ${m.machigai.left}枚）`);
  for (const k of m.ky) out.push(k.fresh ? `- 共通テスト過去問：${k.n}${NEW}` : `- 共通テスト過去問：${k.n}（解いた回 ${k.done}・途中 ${k.part} / ${k.total}回）`);
  if (!m.ky.length && m.kyRec) out.push(`- 共通テスト過去問演習（これまで 設問 ${m.kyRec.q}問・通し ${m.kyRec.dai}大問）`);
  if (m.kyCands.length) out.push(`- 共テの候補（kyotsu に名前のまま書く）：${m.kyCands.join('、')}`);
  for (const s of m.sets) out.push(s.fresh ? `- 過去問セット：${s.base}${NEW}` : `- 過去問セット：${s.base}（記録のある大問 ${s.n}${s.last ? `、最後に解いた日 ${s.last}` : ''}）`);
  for (const t of m.texts ?? []) out.push(`- 本人が登録した教材：${t.n}${t.m ? `（メモ：${t.m}）` : ''}`);
  if (out.length === n0) out.push('- まだありません');
  return out.join('\n');
}

/* ── 案への返事（○×）を次の案に効かせる（2026-12-12、本人の希望「ずっと×でやりつづけてたらそれは出す頻度減らしたり、それでもずっとなら出さないようにする」） ── */

/** 返事を見る日数（この日数より前の返事は忘れる） */
export const REPLY_DAYS = 28;
/** 続けて×がこの回数になったら、×の回数と同じ日数だけ間をあける（2回なら1日おき） */
export const REST_FROM = 2;
/** 続けて×がこの回数になったら出さない（返事を見る日数の間） */
export const STOP_AT = 5;

/**
 * 同じ教材とみなすためのキー。年度（4けた）と「本試・追試」を落とす。
 * 「東大 物理 2015」と「東大 物理 2016」、「共テ 物理 2020 本試（設問別）」と「共テ 物理 2021 追試（設問別）」は同じキーになる
 */
export function offerKey(t) {
  return String(t)
    .replace(/\d{4}/g, ' ')
    .replace(/本試|追試/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+（/g, '（')
    .trim();
}

const dayGap = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * 前の日までの返事を教材ごとにまとめる。days は [{ day, off }]（users/{uid}/today/{day} の off：sig＝その日の案（1行目は日付、2行目から項目）、took＝○にした項目、fix＝決めた）。
 * 決めた日だけ数える（開かなかった日は数えない。共通テスト側で一部だけ答えた日は、no＝×にした項目とあわせて答えた分だけ）。返すのはキーごとの { label: いちばん新しい名前, offered: 出した日数, took: ○の日数, streak: いちばん新しい返事から続けて×の日数, last: 最後に出した日 }
 */
export function replyStats(days, today) {
  const since = addDays(today, -REPLY_DAYS);
  const map = new Map();
  const list = days.filter((d) => d && typeof d.day === 'string' && d.day >= since && d.day < today).sort((a, b) => (a.day < b.day ? -1 : 1));
  for (const { day, off } of list) {
    if (!off || typeof off.sig !== 'string') continue;
    const took = new Set(Array.isArray(off.took) ? off.took : []);
    const no = new Set(Array.isArray(off.no) ? off.no : []);
    // no のある日（2026-12-13〜）は、答えた案（took か no）だけ数える。「入れてよいもの」から外して出さなかった案（2026-12-15〜）は×に数えない。
    // no のない古い形の決めた日は、案の全部（○でなければ×）。no のない fix なしの日（古い形や、決めるのを取り消した日）は数えない
    const hasNo = Array.isArray(off.no);
    if (off.fix !== true && !hasNo) continue;
    const items = off.sig
      .split('\n')
      .slice(1)
      .map((t) => t.trim())
      .filter((t) => t && (hasNo ? took.has(t) || no.has(t) : true));
    if (!items.length) continue;
    const byKey = new Map();
    for (const t of items) {
      const k = offerKey(t);
      const cur = byKey.get(k) ?? { label: t, yes: false };
      cur.label = t;
      if (took.has(t)) cur.yes = true;
      byKey.set(k, cur);
    }
    for (const [k, v] of byKey) {
      const st = map.get(k) ?? { label: v.label, offered: 0, took: 0, streak: 0, last: '' };
      st.label = v.label;
      st.offered++;
      st.last = day;
      if (v.yes) {
        st.took++;
        st.streak = 0;
      } else st.streak++;
      map.set(k, st);
    }
  }
  return map;
}

/**
 * 今日出さない教材のキー。続けて×が STOP_AT 回以上なら出さない（stop）。
 * REST_FROM 回以上なら、最後に出した日から×の回数と同じ日数たつまで出さない（rest。2回なら1日おき、3回なら2日あける）
 */
export function blockedKeys(stats, today) {
  const stop = [];
  const rest = [];
  for (const [k, st] of stats) {
    if (st.streak >= STOP_AT) stop.push(k);
    else if (st.streak >= REST_FROM && dayGap(st.last, today) < st.streak) rest.push(k);
  }
  return { stop, rest };
}

/** Claude に渡す「案への返事」の節。出さないものと、出した回数の多い順に○×の数（多すぎるときは先頭だけ） */
export function replyText(stats, blocked, max = 20) {
  if (!stats.size) return '';
  const name = (k) => stats.get(k)?.label ?? k;
  const out = [`## 案への本人の返事（直近${REPLY_DAYS}日。○ 選んだ・× 外した。年度や本試・追試の違いは同じ教材として数える）`, ''];
  if (blocked.stop.length) out.push(`- 今日は出さない（続けて${STOP_AT}回以上×）：${blocked.stop.map(name).join('、')}`);
  if (blocked.rest.length) out.push(`- 今日は出さない（×が続いたので間をあけている）：${blocked.rest.map(name).join('、')}`);
  const rows = [...stats.values()].sort((a, b) => b.offered - a.offered || (a.last < b.last ? 1 : -1)).slice(0, max);
  for (const st of rows) out.push(`- ${st.label}：○${st.took} ×${st.offered - st.took}${st.streak >= 2 ? `（続けて×${st.streak}回）` : ''}`);
  return out.join('\n');
}

/* ── 案に入れてよいもの（2026-12-15、本人の希望「一回触っちゃったらいらんやつもやってしまうことになるから、案として入れてもいいよって内容をあらかじめ選択しておく」） ── */

/**
 * users/{uid}/home/offer の allow（入れてよい教材のキーの並び。勉強ホームの「Claudeの案に入れてよいもの」で一度でも選ぶとできる。
 * ここにない教材は、あとから使い始めたものも入れない）と free（教材でない項目を入れてよいか。false のときだけ入れない）。
 * texts は登録した教材、yr は年度の範囲（2026-12-16〜）。
 * どれも決めていなければ null（今までどおり、使ったことのある教材を全部）
 */
export function readPick(offer) {
  if (!offer || typeof offer !== 'object') return null;
  const allow = Array.isArray(offer.allow) ? new Set(offer.allow.filter((s) => typeof s === 'string' && s)) : null;
  const free = offer.free !== false;
  const texts = readTexts(offer.texts);
  const yr = readYears(offer.yr);
  return allow || !free || texts.length || yr.length ? { allow, free, texts, yr } : null;
}

/**
 * 年度の範囲（2026-12-16、本人の希望「範囲指定もできるようにしたい年度だとか」）：[{ k: 範囲のキー, a: から, b: まで }]。
 * k は共テが「共テ 物理」（科目）、過去問セットが「東大 物理」（大学と科目）。範囲のない科目は全部の年度
 */
export const YEAR_MAX = 60;
export function readYears(raw) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || typeof x.k !== 'string') continue;
    const k = x.k.replace(/\s+/g, ' ').trim().slice(0, 60);
    const a = Math.round(Number(x.a) || 0);
    const b = Math.round(Number(x.b) || 0);
    if (!k || a < 1900 || b > 2100 || a > b || out.some((r) => r.k === k)) continue;
    out.push({ k, a, b });
    if (out.length === YEAR_MAX) break;
  }
  return out;
}

/** 文の中の年度（4けたの西暦。なければ null） */
export function yearOf(t) {
  const m = String(t).match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/);
  return m ? Number(m[1]) : null;
}

/** 教材のキー（materialKey）の年度の範囲のキー：共テは科目（「共テ 物理」）、過去問セットは大学と科目（km.cells。なければキーそのまま） */
export function rangeKeys(key, km) {
  if (!key) return [];
  if (key.startsWith('共テ ')) return [key.replace(/（[^（）]*）$/, '')];
  return km?.cells?.get(key) ?? [key];
}

/** 案の文の年度が、本人が決めた年度の範囲に入っているか（年度のない文・範囲を決めていない科目は入っている） */
export function pickInRange(pick, key, t, km) {
  if (!pick || !pick.yr?.length) return true;
  const y = yearOf(t);
  if (y === null) return true;
  const ks = rangeKeys(key, km);
  if (!ks.length) return true;
  return ks.some((k) => {
    const r = pick.yr.find((x) => x.k === k);
    return !r || (y >= r.a && y <= r.b);
  });
}

/**
 * 過去問セットの名前（年度なし。materialKey と同じ）→ 大学と科目（「東大 物理」）。users/{uid}/kakoset の各文書の name と cond（u 大学の並び・s 科目）から。
 * 大学が複数のセットは「セット 大学」（名前に大学が入っていればセットの名前のまま）を、その大学に。勉強ホームの kakoCells と同じ付け方（あちらは問題の大学から数える）
 */
export function kakoCells(sets) {
  const m = new Map();
  const put = (name, cell) => {
    const cur = m.get(name) ?? [];
    if (!cur.includes(cell)) m.set(name, [...cur, cell]);
  };
  for (const st of Array.isArray(sets) ? sets : []) {
    if (!st || typeof st.name !== 'string' || !st.cond || typeof st.cond.s !== 'string') continue;
    const base = normT(setBase(st.name));
    const us = (Array.isArray(st.cond.u) ? st.cond.u : []).filter((u) => typeof u === 'string' && u);
    for (const u of us) put(us.length > 1 && !base.includes(u) ? `${base} ${u}` : base, `${u} ${st.cond.s}`);
  }
  return m;
}

/** 本人が登録した教材（「その他」の問題集・参考書など。2026-12-16、本人の希望「テキストの名前登録してその内容メモして後でAIが決める時に参照できるように」）の数と長さ */
export const TEXT_MAX = 20;
export const TEXT_NAME_MAX = 40;
export const TEXT_MEMO_MAX = 300;
/** users/{uid}/home/offer の texts（[{ n: 名前, m: メモ }]）。名前のないもの・同じ名前は捨てる */
export function readTexts(raw) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const n = x && typeof x.n === 'string' ? x.n.replace(/\s+/g, ' ').trim().slice(0, TEXT_NAME_MAX) : '';
    if (!n || out.some((t) => t.n === n)) continue;
    out.push({ n, m: typeof x.m === 'string' ? x.m.trim().slice(0, TEXT_MEMO_MAX) : '' });
    if (out.length === TEXT_MAX) break;
  }
  return out;
}

/** 案に入れてよい登録した教材（一度も選んでいなければ全部） */
export const pickTexts = (pick) => (pick ? pick.texts.filter((t) => !pick.allow || pick.allow.has(t.n)) : []);

/** 勉強ホームの、残りを数えない教材（勉強ホームの src/today/logic.ts の APPS と同じ名前） */
export const APP_NAMES = ['東大リスニング'];

const normT = (t) => String(t).replace(/\s+/g, ' ').trim();
const compactT = (t) => String(t).replace(/\s+/g, '');

/** 共テの科目と解き方のキー（勉強ホームの src/today/logic.ts の kyPickKey と同じ）。「共テ 物理（設問別）」「共テ 物理（通し）」「共テ 物理（解き直し）」 */
export const kyPickKey = (subject, tag) => `共テ ${subject}（${tag}）`;
const kyTag = (g, unit) => (g === 't' ? '通し' : g === 'r' ? '解き直し' : unit === '大問' ? '大問別' : '設問別');

/**
 * 案の文から教材のキーを決めるための材料。decks は暗記カードの行の名前（一度も解いていないものも）、bases は過去問セットの名前（後ろの年度を落としたもの）、
 * ksum は共通テスト側のまとめ（候補の名前 → 科目と解き方を cat から引く。cat にない古いまとめは offerKey）
 */
export function pickKeys({ decks = [], bases = [], ksum = null, texts = [], cells = new Map() }) {
  const byK = new Map();
  const cat = Array.isArray(ksum?.cat) ? ksum.cat : [];
  for (const c of cat) {
    if (!c || typeof c.n !== 'string' || !c.n) continue;
    const n = c.n.slice(0, 60);
    if (typeof c.s === 'string' && c.s) byK.set('r:' + c.s, kyPickKey(n, '解き直し'));
    for (const x of Array.isArray(c.ex) ? c.ex : []) if (x && typeof x.k === 'string' && x.k) byK.set(x.k, kyPickKey(n, kyTag(x.g === 't' ? 't' : 'd', c.u)));
  }
  const ky = new Map();
  const put = (l, k) => {
    if (typeof l === 'string' && l.trim()) ky.set(normT(l.slice(0, 60)), byK.get(k) ?? offerKey(normT(l)));
  };
  for (const c of cat) for (const x of Array.isArray(c?.ex) ? c.ex : []) if (x) put(x.l, x.k);
  for (const it of Array.isArray(ksum?.items) ? ksum.items : []) if (it) put(it.l, it.k);
  return { decks: new Set(decks.map(normT)), bases: [...new Set(bases.map(normT))].filter(Boolean), ky, names: [...new Set([...texts.map(normT), ...APP_NAMES])].filter(Boolean), cells };
}

/**
 * 案の文（または候補の名前）の教材のキー。暗記カードの行は名前そのまま、まちがいカードは「まちがいカード」、
 * 過去問セットの年度（「東大 物理 2015」）は年度を落とした名前（大学が複数のセットは「セット 大学」）、共テの回・解き直しは科目と解き方（kyPickKey）。
 * 名前どおりでない文も、暗記カード・過去問セット・登録した教材・東大リスニングの名前が入っていればその教材（空白は見ない。長い名前を先に）。どれでもなければ null（教材でない項目）
 */
export function materialKey(t, km) {
  const s = normT(t);
  if (!s) return null;
  if (km.decks.has(s)) return s;
  if (km.ky.has(s)) return km.ky.get(s);
  if (KY_LABEL.test(s)) return offerKey(s);
  const y = s.match(/^(.*\S)\s+\d{4}$/);
  if (y && km.bases.some((b) => y[1] === b || y[1].startsWith(b + ' '))) return y[1];
  const c = compactT(s);
  if (c.includes('まちがいカード')) return 'まちがいカード';
  let best = null;
  for (const l of [...km.decks, ...km.bases, ...(km.names ?? [])]) {
    const lc = compactT(l);
    if (lc.length >= 3 && c.includes(lc) && (!best || lc.length > compactT(best).length)) best = l;
  }
  return best;
}

/**
 * その教材（materialKey。null は教材でない項目）を案に入れてよいか。
 * bases は過去問セットの名前：大学が複数のセットで名前だけのとき（「旧帝大 物理」）は、そのセットのどれかの大学を入れていればよい
 */
export function pickAllows(pick, key, bases = []) {
  if (!pick) return true;
  if (key === null) return pick.free;
  if (!pick.allow) return true;
  if (pick.allow.has(key)) return true;
  return bases.includes(key) && [...pick.allow].some((a) => a.startsWith(key + ' '));
}

/**
 * 使ったことのある教材（usedMaterials）から、入れてよいものだけを残す。factsText に渡す。
 * 2026-12-16〜（本人の希望「今使ってない教材も入れていいよ」）：まだ使っていない教材も、本人が選んだものは足す（fresh）。
 * never は一度も解いていない暗記カードの行の名前、allBases は過去問セットすべての名前（解いていないものも）、ksum は共テのまとめ（科目の一覧 cat）。
 * 登録した教材（texts）は入れてよいものを足す
 */
export function pickMaterials(m, pick, km, { never = [], allBases = [], ksum = null } = {}) {
  if (!pick) return m;
  const texts = pickTexts(pick);
  if (!pick.allow) {
    if (!pick.yr?.length) return { ...m, texts };
    // 年度の範囲だけ決めた人：範囲の外の共テの候補を外し、範囲の中の回から始める
    const starters = starterKy(ksum, pick);
    return {
      ...m,
      kyCands: [...m.kyCands.filter((l) => pickInRange(pick, materialKey(l, km), l, km)), ...starters.map((x) => x.l).filter((l) => !m.kyCands.includes(l))],
      kyStart: starters,
      texts,
    };
  }
  const allow = [...pick.allow];
  const ok = (key) => pickAllows(pick, key, km.bases);
  const usedDecks = new Set(m.decks.map((d) => d.label));
  const usedSets = new Set(m.sets.map((x) => x.base));
  const usedKy = new Set(m.ky.map((k) => k.n));
  const kyOk = (n) => allow.some((a) => a.startsWith(`共テ ${n}（`));
  const freshKy = [];
  for (const c of Array.isArray(ksum?.cat) ? ksum.cat : []) {
    const n = c && typeof c.n === 'string' ? c.n.slice(0, 60) : '';
    if (n && !usedKy.has(n) && kyOk(n) && !freshKy.some((k) => k.n === n)) freshKy.push({ n, done: 0, part: 0, total: Array.isArray(c.ex) ? c.ex.length : 0, fresh: true });
  }
  const starters = starterKy(ksum, pick);
  return {
    ...m,
    decks: [
      ...m.decks.filter((d) => ok(d.label)),
      ...[...new Set(never)].filter((l) => !usedDecks.has(l) && ok(l)).map((label) => ({ label, last: 0, lastDay: '', left: null, fresh: true })),
    ],
    machigai: m.machigai && ok('まちがいカード') ? m.machigai : null,
    ky: [...m.ky.filter((k) => kyOk(k.n)), ...freshKy],
    kyCands: [...m.kyCands.filter((l) => ok(materialKey(l, km)) && pickInRange(pick, materialKey(l, km), l, km)), ...starters.map((x) => x.l).filter((l) => !m.kyCands.includes(l))],
    kyStart: starters,
    kyRec: allow.some((a) => a.startsWith('共テ ')) ? m.kyRec : null,
    sets: [
      ...m.sets.filter((x) => ok(x.base)),
      ...[...new Set(allBases.map(normT))].filter((b) => b && !usedSets.has(b) && ok(b)).map((base) => ({ base, n: 0, last: '', fresh: true })),
    ],
    texts,
  };
}

/**
 * 本人が選んだのに候補のない共テの科目と解き方（まだ解いていない科目・解き方。共通テスト側は記録のない科目・解き方に候補を出さない）の、始める回。
 * まだ解いていない回のうち、本試のいちばん古い年度（本試がなければいちばん古い回）。返すのは候補と同じ形 { k, l, u, n }
 */
export function starterKy(ksum, pick) {
  if (!pick || (!pick.allow && !pick.yr?.length)) return [];
  const inYr = (n, y) => {
    const r = (pick.yr ?? []).find((x) => x.k === `共テ ${n}`);
    return !r || !(Number(y) > 0) || (Number(y) >= r.a && Number(y) <= r.b);
  };
  // 「入れてよいもの」を選んでいない人は、年度の範囲を決めた科目の、使ったことのある解き方だけ
  const usedKind = (n, g, c) =>
    (pick.yr ?? []).some((r) => r.k === `共テ ${n}`) && (Array.isArray(c.ex) ? c.ex : []).some((x) => x && (x.g === 't' ? 't' : 'd') === g && (x.w ?? 0) > 0);
  const cands = new Set((Array.isArray(ksum?.items) ? ksum.items : []).filter((it) => it && it.c && typeof it.k === 'string').map((it) => it.k));
  const out = [];
  for (const c of Array.isArray(ksum?.cat) ? ksum.cat : []) {
    if (!c || typeof c.n !== 'string' || !c.n) continue;
    const n = c.n.slice(0, 60);
    for (const g of ['d', 't']) {
      // 選んだ解き方（選んでいない人は、使ったことのある解き方）
      if (pick.allow ? !pick.allow.has(kyPickKey(n, kyTag(g, c.u))) : !usedKind(n, g, c)) continue;
      const ex = (Array.isArray(c.ex) ? c.ex : []).filter((x) => x && typeof x.k === 'string' && typeof x.l === 'string' && (x.g === 't' ? 't' : 'd') === g);
      if (!ex.length || ex.some((x) => cands.has(x.k) && inYr(n, x.y))) continue;
      const open = ex.filter((x) => x.w !== 2 && inYr(n, x.y)).sort((a, b) => (Number(a.y) || 0) - (Number(b.y) || 0));
      const pickEx = open.find((x) => String(x.e ?? x.l).includes('本試')) ?? open[0];
      if (pickEx) out.push({ k: pickEx.k, l: normT(pickEx.l).slice(0, 60), u: g === 't' || c.u === '大問' ? '大問' : '問', n: Math.max(0, Math.round(Number(pickEx.n) || 0)) });
    }
  }
  return out;
}

/** 頼み方に足す、本人が選んだ「入れてよいもの」の節。決めていなければ '' */
export function pickText(pick) {
  if (!pick) return '';
  const out = ['## 本人が選んだ「Claudeの案に入れてよいもの」', ''];
  if (pick.allow) {
    out.push('- 「この人が使ったことのある教材」と要約の候補は、本人が入れてよいと選んだものだけにしてある。ほかの教材は、使ったことがあっても入れない。');
    out.push('- 「まだ使っていない。本人が入れてよいと選んだ」教材は入れてよい。始めるときは量を少なめにする。');
    const kys = [...pick.allow].filter((a) => a.startsWith('共テ ')).sort();
    out.push(
      kys.length
        ? `- 共通テストで入れてよい科目と解き方：${kys.map((k) => k.replace(/^共テ /, '')).join('、')}（kyotsu には、この科目と解き方の候補だけを書く）`
        : '- 共通テストの回と解き直しは入れない（kyotsu は空にする）。',
    );
  }
  if (pick.yr?.length)
    out.push(
      `- 年度の範囲（この外の年度の回・問題は入れない。ほかの科目は全部の年度）：${pick.yr.map((r) => `${r.k.replace(/^共テ /, '共テの')} ${r.a}〜${r.b}年度`).join('、')}`,
    );
  if (pickTexts(pick).length) out.push('- 「本人が登録した教材」は、名前を文の頭にそのまま書き、メモ（進み方・範囲）に合わせて今日やる範囲を書く（例：「青チャート 数学IA 例題51〜60」）。');
  out.push(pick.free ? '- 教材でない項目（長期の目標から考えた項目など）は入れてよい。' : '- 教材でない項目（長期の目標から考えた項目・自由な文の項目）は入れない。items は入れてよい教材だけにする。');
  return out.join('\n');
}

/**
 * 要約の文から、入れてよいものに選ばれていない教材の行を外す：「＋ 追加」に出ている候補・使ったことのある暗記カード・過去問セットの進み具合。
 * 今日やることと前の日までの記録の行は残す（本人が入れたもの・やったことなので）
 */
export function dropDenied(text, pick, km) {
  if (!pick || (!pick.allow && !pick.yr?.length)) return text;
  const ok = (t) => {
    const k = materialKey(t, km) ?? normT(t);
    return pickAllows(pick, k, km.bases) && pickInRange(pick, k, t, km);
  };
  const out = [];
  let sec = '';
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) sec = line.includes('「＋ 追加」に出ている候補') ? 'cand' : line.includes('使ったことのある暗記カード') ? 'deck' : line.includes('過去問セットの進み具合') ? 'kako' : '';
    else if (!line.trim()) sec = '';
    else if (sec && line.startsWith('- ') && line !== '- なし') {
      const t = line.slice(2);
      if (sec === 'cand' && !ok(t)) continue;
      if (sec === 'deck' && !ok(t.replace(/（.*$/, ''))) continue;
      if (sec === 'kako' && !pickAllows(pick, normT(t.split('：')[0]), km.bases)) continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

/** 案を作れるだけの記録があるか（要約か、使ったことのある教材がある） */
export function hasMaterial(text, m) {
  return !!text.trim() || m.decks.length > 0 || !!m.machigai || m.ky.length > 0 || !!m.kyRec || m.sets.length > 0 || (m.texts?.length ?? 0) > 0;
}

/* ── Claude への頼み方と答えの整え方 ── */

export const SYSTEM = [
  'あなたは、日本の大学受験生の勉強を手伝うコーチです。',
  '渡された学習記録の要約を読み、その生徒が今日やるとよいことを、優先度の高い順に、目安時間をつけて提案します。',
  '- 項目は1〜6個（使っている教材が少なければ少なくてよい）。text は60字以内の短い日本語で、何をやるかがすぐわかる書き方にする。',
  '- 案に入れる教材は、要約の「この人が使ったことのある教材」（本人が選んだ、まだ使っていない教材と、本人が登録した教材を含む）・今日やること・候補にあるものだけにする。一度も使ったことのない教材（単語帳・暗記カードのデッキ・問題集・過去問セット・リスニングなど）は、名前を挙げても一般的な言い方でも入れない。本人が要望（長期の目標など）に書いたことは入れてよい。',
  '- 使っている暗記カード（単語帳）があれば、今日の残りがあるもの・最近解いているものを入れる。名前は「この人が使ったことのある教材」の暗記カードの名前のまま書く。',
  '- 案は2つに分ける。items は勉強ホームの今日やること（共通テスト過去問演習の回・解き直し以外）、kyotsu は共通テスト過去問演習の今日やること（共テの回と解き直しだけ）。共テの回と解き直しは items に入れない。',
  '- 並び順がそのまま優先度になる。本人が書いた要望（長期の目標・仕上げたいこと。期限があればその近さ）に役立つものを先にする。要望に案の作り方の希望（多めにしたい科目・量など）があれば、ほかの決まりに反しない範囲で従う。',
  '- minutes はその項目の目安時間（分、整数）。過去問はかかった時間の平均、暗記カードは今日の残り枚数とこれまでの進み方、前の日までの今日やることの済み具合から見積もる。記録がなければ、ふつうの受験生が解く時間で見積もる。',
  '- 目安の合計は、その日の上限（平日は8時間、休日は16時間。依頼文に書く）を超えない。休日だから上限いっぱいにする必要はない。',
  '- 前の日までに済まなかった項目や、目安の合計が多すぎて残った日があれば、それを踏まえて量を決める。',
  '- 暗記カードの行（要約の今日やることにある名前）を入れるときは、その名前のまま書く。',
  '- 要約の「「＋ 追加」に出ている候補」にある名前は、一字も変えずにそのまま書く（そうすると記録から自動で済みが付く）。',
  '- kyotsu には、要約の「共テの候補」（「共テ」で始まり「（設問別）」「（大問別）」「（通し）」「（解き直し）」で終わる名前）から、今日やる回と解き直しを優先度の高い順に0〜4個、一字も変えずに書く。共テの候補がなければ kyotsu は空にする。自由な文や候補にない名前は書かない。',
  '- kyotsu の minutes は、その行に今日使う目安の時間（分、15〜180）。本人がこの時間を見て変えると、それに見合う大問数・問題数が出る。通しは1科目分の試験時間、設問別・大問別は1大問15〜25分、解き直しは30分前後をめやすにし、前の日までの進み具合で増減する。',
  '- 要約の「方針」が「共通テスト中心」なら、kyotsu を厚めにする（3〜4個、合計2〜4時間ほど）。「記録に合わせる」なら、kyotsu は進めている科目を中心に1〜2個にする。',
  '- items と kyotsu の目安の合計を、その日の上限に収める。',
  '- 今日やることにすでに入っていて済んでいない項目は、重ねて出さない。',
  '- 「案への本人の返事」の「今日は出さない」にある項目は、年度や本試・追試を変えても入れない（同じ教材・同じ科目の同じ解き方）。○をよく選ぶ教材を優先し、×が多い教材は減らす。',
  '- 記録から読み取れないこと（体調・予定など）は決めつけない。',
  '- note には、今日の進め方のひとことを80字以内で書く。',
].join('\n');

export const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, minutes: { type: 'integer' } },
        required: ['text', 'minutes'],
        additionalProperties: false,
      },
    },
    kyotsu: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, minutes: { type: 'integer' } },
        required: ['text', 'minutes'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'kyotsu', 'note'],
  additionalProperties: false,
};

/** 目安の合計の上限（分）。本人の希望（2026-12-11）：平日はおよそ8時間、休日はおよそ16時間 */
export const DAY_CAP = { w: 480, h: 960 };

/**
 * その日が平日か休日か。勉強ホームの要約の「平日と休日」の行（- 2026-12-12（土）：休日 …）を読む。
 * 要約にその日がなければ、土日を休日とする（祝日は要約の側で見ている）
 */
export function dayKind(today, text) {
  const m = typeof text === 'string' ? text.match(new RegExp(`^- ${today}（.）：(平日|休日)`, 'm')) : null;
  if (m) return m[1] === '休日' ? 'h' : 'w';
  const w = new Date(`${today}T00:00:00Z`).getUTCDay();
  return w === 0 || w === 6 ? 'h' : 'w';
}

export function userPrompt(today, text, kind = 'w') {
  const cap = DAY_CAP[kind] ?? DAY_CAP.w;
  return `今日の学習日は ${today} で、${kind === 'h' ? '休日' : '平日'}です（朝4時区切り）。items と kyotsu の目安の合計は ${cap / 60}時間（${cap}分）以内にしてください。\n\n${text}\n\nこの生徒の今日の案を出してください。`;
}

/** 共通テスト過去問の回の名前（共通テスト側の src/home-sum.js が付ける形）。2026-12-13〜 勉強ホームの案には入れず、共テ専用の案（kyotsu）に書く */
export const KY_LABEL = /^共テ .+（(設問別|大問別|通し|解き直し)）$/;
/** 勉強ホームの案から外す共テの行（回の名前と、「共テ」で始まる解き直し・復習の文） */
export const isKyRow = (t) => KY_LABEL.test(t) || (/^共テ/.test(t) && /解き直し|復習/.test(t));
/** 共テ専用の案の行の数と、1行の目安の上限（分） */
export const KY_MAX = 4;
export const KY_MINS_MAX = 180;

/**
 * 共テ専用の案（users/{uid}/kyoffer/today。共通テスト過去問演習の「今日やること（共通テスト）」が読む）を整える。
 * 行は共テの候補（cands）の名前と一字も違わないものだけ、KY_MAX 個まで。mins は同じ並びの目安（0〜KY_MINS_MAX。0 はわからない）。
 * cap（分）を超える行は並びの順に落とす（先頭の1つは残す）。block（offerKey）に入っている行も落とす。行がなければ null
 */
export function cleanKy(raw, today, cands = [], cap = Infinity, block = []) {
  const list = raw && Array.isArray(raw.kyotsu) ? raw.kyotsu : [];
  const ok = new Set(cands);
  const blocked = new Set(block);
  const items = [];
  const mins = [];
  let total = 0;
  for (const it of list) {
    const t = it && typeof it.text === 'string' ? it.text.replace(/\s+/g, ' ').trim() : '';
    if (!t || !ok.has(t) || items.includes(t) || blocked.has(offerKey(t))) continue;
    const r = Number.isFinite(it.minutes) ? Math.round(it.minutes) : 0;
    const m = r > 0 ? Math.min(r, KY_MINS_MAX) : 0;
    if (items.length && total + m > cap) continue;
    total += m;
    items.push(t);
    mins.push(m);
    if (items.length === KY_MAX) break;
  }
  if (!items.length) return null;
  return { day: today, items, mins };
}

/** 共テ専用の案の行ごとの回・解き直しの見出し（kakomon_home/sum の候補の k・u・n）。どれも見つからなければ null */
export function kyIts(items, cands) {
  const list = Array.isArray(cands) ? cands : [];
  const its = items.map((t) => {
    const it = list.find((x) => x && typeof x.l === 'string' && x.l.replace(/\s+/g, ' ').trim() === t && typeof x.k === 'string' && x.k);
    return it ? { k: it.k, u: it.u === '大問' ? '大問' : '問', n: Math.max(0, Math.round(Number(it.n) || 0)) } : null;
  });
  return its.some(Boolean) ? its : null;
}

/** 共テ専用の案の目安の合計（勉強ホームの案の上限から引く分） */
export const kyTotal = (ky) => (ky ? ky.mins.reduce((a, m) => a + m, 0) : 0);

/**
 * firestore.rules の inbox に合う形に整える（1〜8個、1つ60字まで、note は200字まで）。
 * items は優先度の高い順、mins は同じ並びの目安の分（1〜480。わからないものは 0）。
 * cap（分）を渡すと、目安の合計がそれを超える項目は並びの順に落とす（先頭の1つは残す）。
 * 共通テストの回・解き直し（isKyRow）は入れない（2026-12-13〜 共テ専用の案 cleanKy に分けた）。
 * drop に入っている名前（一度も解いていない暗記カードの行など）と、block に入っているキー（offerKey。×が続いて今日は出さない教材）の項目は落とす。
 * deny（文 → true）の項目も落とす（本人が「入れてよいもの」に選んでいない教材。2026-12-15〜）。
 * 古い形（items が文字列の並び）も受ける
 */
export function cleanOffer(raw, today, cap = Infinity, drop = [], block = [], deny = null) {
  if (!raw || !Array.isArray(raw.items)) return null;
  const bad = new Set(drop);
  const blocked = new Set(block);
  const seen = new Set();
  const items = [];
  const mins = [];
  let total = 0;
  for (const it of raw.items) {
    const text = typeof it === 'string' ? it : it && typeof it.text === 'string' ? it.text : null;
    if (text === null) continue;
    const t = text.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!t || seen.has(t) || bad.has(t) || blocked.has(offerKey(t)) || isKyRow(t) || (deny && deny(t))) continue;
    const r = it && typeof it === 'object' && Number.isFinite(it.minutes) ? Math.round(it.minutes) : 0;
    const m = r > 0 ? Math.min(r, 480) : 0;
    if (items.length && total + m > cap) continue;
    seen.add(t);
    total += m;
    items.push(t);
    mins.push(m);
    if (items.length === 8) break;
  }
  if (!items.length) return null;
  const out = { day: today, items };
  if (mins.some((m) => m > 0)) out.mins = mins;
  const note = typeof raw.note === 'string' ? raw.note.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  if (note) out.note = note;
  return out;
}

/* ── トークンの上限 ── */

/** 1回の答えで使ったトークン（入力・キャッシュ・出力すべて） */
export function usedTokens(u) {
  if (!u) return 0;
  return (
    (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
  );
}

/** この1回を頼んでも上限を超えないか（入力の数 + 答えの最大の長さ で見積もる） */
export function fits(used, limit, inputTokens, maxTokens) {
  return used + inputTokens + maxTokens <= limit;
}

/** 残りの割合（0〜100、小数1けた） */
export function leftPercent(used, limit) {
  if (!(limit > 0)) return 0;
  return Math.max(0, Math.round((1 - used / limit) * 1000) / 10);
}

/** 記録用の数え（区切りが変わったら0から） */
export function startUsage(prev, period, limit, mode) {
  const same = prev && prev.period === period;
  return {
    period,
    mode,
    limit,
    used: same ? Number(prev.used) || 0 : 0,
    calls: same ? Number(prev.calls) || 0 : 0,
  };
}
