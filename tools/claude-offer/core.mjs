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
  '渡された学習記録の要約を読み、その生徒が今日やるとよいことを提案します。',
  '- 項目は3〜6個。1つは60字以内の短い日本語で、何をやるかがすぐわかる書き方にする。',
  '- 要約の「「＋ 追加」に出ている候補」にある名前は、一字も変えずにそのまま書く（そうすると記録から自動で済みが付く）。',
  '- 今日やることにすでに入っていて済んでいない項目は、重ねて出さない。',
  '- 記録から読み取れないこと（体調・予定など）は決めつけない。',
  '- 今日やることに本人が付けた優先度・目安時間・「やりたい」「やりたくない」の印があれば尊重する。優先度の高いものと、やりたいものを先に。やりたくない項目は無理に増やさず、必要なら短く分けた形で出す。目安の合計がすでに多い日は、項目を少なめにする。',
  '- note には、今日の進め方のひとことを80字以内で書く。',
].join('\n');

export const SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: { type: 'string' } },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};

export function userPrompt(today, text) {
  return `今日の学習日は ${today} です（朝4時区切り）。\n\n${text}\n\nこの生徒の今日の案を出してください。`;
}

/** firestore.rules の inbox に合う形に整える（1〜8個、1つ60字まで、note は200字まで） */
export function cleanOffer(raw, today) {
  if (!raw || !Array.isArray(raw.items)) return null;
  const seen = new Set();
  const items = [];
  for (const it of raw.items) {
    if (typeof it !== 'string') continue;
    const t = it.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    items.push(t);
    if (items.length === 8) break;
  }
  if (!items.length) return null;
  const out = { day: today, items };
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
