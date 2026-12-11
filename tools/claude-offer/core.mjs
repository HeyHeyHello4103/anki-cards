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

/**
 * 本人が「毎朝自動で受け取る」をオンにしていて、合言葉があり、
 * この1週間に勉強ホームか共通テスト過去問演習を使った（要約が新しい）人だけ。
 * 返すのは Claude に渡す要約の文だけ（名前・メール・uid は入れない）。
 */
export function pickDigest(offer, digest, today, days = 7) {
  if (!offer || offer.auto !== true || !validCode(offer.code)) return { skip: 'off' };
  if (!digest) return { skip: 'nodigest' };
  const since = addDays(today, -days);
  const parts = [];
  const home = digest.home;
  const kyotsu = digest.kyotsu;
  let fresh = false;
  if (home && typeof home.text === 'string' && home.text.trim()) {
    parts.push(`## 勉強ホームの要約（${home.day ?? '日付不明'} に書かれたもの）\n\n${home.text.trim()}`);
    if (typeof home.day === 'string' && home.day >= since) fresh = true;
  }
  if (kyotsu && typeof kyotsu.md === 'string' && kyotsu.md.trim()) {
    parts.push(`## 共通テスト過去問演習の学習記録（${kyotsu.day ?? '日付不明'} に書かれたもの）\n\n${kyotsu.md.trim()}`);
    if (typeof kyotsu.day === 'string' && kyotsu.day >= since) fresh = true;
  }
  if (!parts.length) return { skip: 'nodigest' };
  if (!fresh) return { skip: 'stale' };
  // 長すぎる要約は先頭だけ（トークンの使いすぎを防ぐ）
  let text = parts.join('\n\n');
  if (text.length > 12000) text = text.slice(0, 12000) + '\n\n（以下省略）';
  return { code: offer.code, text };
}

/* ── Claude への頼み方と答えの整え方 ── */

export const SYSTEM = [
  'あなたは、日本の大学受験生の勉強を手伝うコーチです。',
  '渡された学習記録の要約を読み、その生徒が今日やるとよいことを、優先度の高い順に、目安時間をつけて提案します。',
  '- 項目は3〜6個。text は60字以内の短い日本語で、何をやるかがすぐわかる書き方にする。',
  '- 並び順がそのまま優先度になる。本人が書いた長期の目標・仕上げたいこと（期限があればその近さ）に役立つものを先にする。',
  '- minutes はその項目の目安時間（分、整数）。過去問はかかった時間の平均、暗記カードは今日の残り枚数とこれまでの進み方、前の日までの今日やることの済み具合から見積もる。記録がなければ、ふつうの受験生が解く時間で見積もる。',
  '- 目安の合計は、その日の上限（平日は8時間、休日は16時間。依頼文に書く）を超えない。休日だから上限いっぱいにする必要はない。',
  '- 前の日までに済まなかった項目や、目安の合計が多すぎて残った日があれば、それを踏まえて量を決める。',
  '- 暗記カードの行（要約の今日やることにある名前）を入れるときは、その名前のまま書く。',
  '- 要約の「「＋ 追加」に出ている候補」にある名前は、一字も変えずにそのまま書く（そうすると記録から自動で済みが付く）。',
  '- 共通テスト過去問の回と解き直し（「共テ」で始まり「（設問別）」「（大問別）」「（通し）」「（解き直し）」で終わる候補の名前）は、時間で区切らず中身で選ぶ。候補の名前をそのまま書き、minutes は 0 にする。共テの解き直しは、自由な文で書かず、候補の「共テ 科目（解き直し）」を使う。本人がその日に使える時間を入れると、それに見合う大問数・問題数が出る。ほかの項目の目安の合計は、共テの項目1つにつき1時間ほど残して上限に収める。',
  '- 今日やることにすでに入っていて済んでいない項目は、重ねて出さない。',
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
    note: { type: 'string' },
  },
  required: ['items', 'note'],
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
  return `今日の学習日は ${today} で、${kind === 'h' ? '休日' : '平日'}です（朝4時区切り）。目安の合計は ${cap / 60}時間（${cap}分）以内にしてください。\n\n${text}\n\nこの生徒の今日の案を出してください。`;
}

/** 共通テスト過去問の回の名前（共通テスト側の src/home-sum.js が付ける形）。目安は付けず、本人が時間を入れる */
export const KY_LABEL = /^共テ .+（(設問別|大問別|通し|解き直し)）$/;
/** 上限の計算で、共テの回1つに見込んでおく分 */
export const KY_RESERVE = 60;

/**
 * firestore.rules の inbox に合う形に整える（1〜8個、1つ60字まで、note は200字まで）。
 * items は優先度の高い順、mins は同じ並びの目安の分（1〜480。わからないものは 0）。
 * cap（分）を渡すと、目安の合計がそれを超える項目は並びの順に落とす（先頭の1つは残す）。
 * 共通テストの回（KY_LABEL）は目安を 0 にし、上限の計算では1つ KY_RESERVE 分と見込む（本人が入れる時間の分を残す）。
 * 古い形（items が文字列の並び）も受ける
 */
export function cleanOffer(raw, today, cap = Infinity) {
  if (!raw || !Array.isArray(raw.items)) return null;
  const seen = new Set();
  const items = [];
  const mins = [];
  let total = 0;
  for (const it of raw.items) {
    const text = typeof it === 'string' ? it : it && typeof it.text === 'string' ? it.text : null;
    if (text === null) continue;
    const t = text.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!t || seen.has(t)) continue;
    const ky = KY_LABEL.test(t);
    const r = !ky && it && typeof it === 'object' && Number.isFinite(it.minutes) ? Math.round(it.minutes) : 0;
    const m = r > 0 ? Math.min(r, 480) : 0;
    const w = ky ? KY_RESERVE : m;
    if (items.length && total + w > cap) continue;
    seen.add(t);
    total += w;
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
