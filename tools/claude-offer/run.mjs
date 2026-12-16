// 毎朝の「Claudeの案」を、前の日にログインした利用者の分だけサーバー側で作る（docs/CLAUDE-OFFER.md）。
// .github/workflows/claude-offer.yml から動く。リポジトリは公開なので、ログには uid・要約・案の中身を出さない（数だけ）。
//
// 環境変数：
//   GCP_TOKEN            … Google Cloud の短い期限の証明書（Workload Identity 連携でもらう。サービスアカウント claude-offer）
//   ANTHROPIC_API_KEY    … Claude API の鍵（GitHub の Secrets）
//   CLAUDE_TOKEN_LIMIT   … 使ってよいトークンの上限（GitHub の Variables）。ないときは Claude を呼ばない
//   CLAUDE_TOKEN_PERIOD  … month（初めの値。月ごとに0から）／total（区切らない）
//   CLAUDE_MODEL         … 使うモデル（初めの値 claude-opus-5-5）
//   MODE                 … run（ふつう）／dry（Claude を呼ばず、作る人数と見積もりだけ）／again（今日の案がもうある人も作り直す。手動だけ）
//                          ky（今日の共テ専用の案だけを、まだない人の分作る。手動だけ。勉強ホームで今日の案をもう決めた人は作らない）／kydry（ky の見積もりだけ）
//
// 2026-12-13〜 案は2つ：勉強ホームの案 users/{uid}/inbox/{合言葉}（共テの行は入れない）と、
// 共テ専用の案 users/{uid}/kyoffer/today（共通テスト過去問演習の「今日やること（共通テスト）」が読む。本人の希望「共通テストのとこだけで完結させたい」）
import { appendFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import {
  SCHEMA,
  SYSTEM,
  CARD_SRC,
  addDays,
  blockedKeys,
  cleanKy,
  cleanOffer,
  isKyRow,
  kyIts,
  kyTotal,
  DAY_CAP,
  dayKind,
  digestText,
  dropDenied,
  dropUntriedKako,
  factsText,
  fallbackDigest,
  fits,
  fromFields,
  hasMaterial,
  kyActivity,
  setBase,
  kakoCells,
  pickInRange,
  kyFocus,
  lastActive,
  leftPercent,
  materialKey,
  newCode,
  periodKey,
  pickAllows,
  pickKeys,
  pickMaterials,
  pickText,
  readPick,
  replyStats,
  replyText,
  startUsage,
  studyDay,
  toFields,
  usedMaterials,
  usedSince,
  userPrompt,
  usedTokens,
  validCode,
  wantsOffer,
} from './core.mjs';

const BASE = process.env.FIRESTORE_BASE || 'https://firestore.googleapis.com/v1/projects/anki-cards-81b14/databases/(default)/documents';
const MAX_TOKENS = 3000;
const env = process.env;
const MODE = ['dry', 'again', 'ky', 'kydry'].includes(env.MODE) ? env.MODE : 'run';
const KY_ONLY = MODE === 'ky' || MODE === 'kydry';
const DRY = MODE === 'dry' || MODE === 'kydry';
const MODEL = (env.CLAUDE_MODEL || '').trim() || 'claude-opus-5-5';
const PERIOD = env.CLAUDE_TOKEN_PERIOD === 'total' ? 'total' : 'month';
const LIMIT = Math.floor(Number(env.CLAUDE_TOKEN_LIMIT || 0));
const lines = [];
const say = (s) => {
  console.log(s);
  lines.push(s);
};
const summary = () => {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
};

async function fs(method, path, body) {
  const res = await fetch(`${BASE}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.GCP_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore ${method} ${res.status}`);
  return res.json();
}
const getDoc = async (path) => {
  const d = await fs('GET', path);
  return d ? fromFields(d.fields) : null;
};
const putDoc = (path, obj) => fs('PATCH', path, { fields: toFields(obj) });

/** 集まり（コレクション）の文書をすべて読む。返すのは { id, data } の並び */
async function listDocs(path) {
  const out = [];
  let token = '';
  do {
    const d = await fs('GET', `${path}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
    for (const doc of d?.documents ?? []) out.push({ id: doc.name.split('/').pop(), data: fromFields(doc.fields) });
    token = d?.nextPageToken ?? '';
  } while (token);
  return out;
}

/** 利用者（users の文書。中身のない文書も含める） */
async function listUsers() {
  const out = [];
  let token = '';
  do {
    const q = `users?showMissing=true&pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
    const d = await fs('GET', q);
    for (const doc of d?.documents ?? []) out.push({ uid: doc.name.split('/').pop(), data: fromFields(doc.fields) });
    token = d?.nextPageToken ?? '';
  } while (token);
  return out;
}

/** 合言葉だけを書く（「毎朝自動で受け取る」などほかの値はそのまま） */
const putCode = (uid, code) =>
  fs('PATCH', `users/${uid}/home/offer?updateMask.fieldPaths=code&updateMask.fieldPaths=at`, { fields: toFields({ code, at: Date.now() }) });

async function main() {
  const today = studyDay(Date.now());
  const period = periodKey(PERIOD, today);
  say(`## Claudeの案（${today}）`);
  if (!env.GCP_TOKEN) throw new Error('Google Cloud に入れませんでした');

  const statsPath = 'stats/claude-offer';
  const usage = startUsage(await getDoc(statsPath), period, LIMIT, PERIOD);
  // 試し（dry）のときは記録を変えない
  const save = (last) => (DRY ? Promise.resolve() : putDoc(statsPath, { ...usage, model: MODEL, at: Date.now(), last }));
  let est = usage.used;

  // 2026-12-12 から：前の学習日（朝4時区切り）か今日に、勉強ホーム・共通テスト過去問演習・暗記カードのどれかを使った人全員
  // （本人の希望「前日ログインしてる人全員に配布されるように」）。「毎朝自動で受け取る」をオフにした人は作らない
  const yesterday = addDays(today, -1);
  const targets = [];
  const skipped = { off: 0, stale: 0, already: 0, empty: 0 };
  let newCodes = 0;
  let kyN = 0; // 共テ専用の案を書いた人
  let restN = 0; // ×が続いて今日は出さない教材がある人
  let pickN = 0; // 「Claudeの案に入れてよいもの」を選んでいる人
  for (const { uid, data: user } of await listUsers()) {
    const offer = await getDoc(`users/${uid}/home/offer`);
    if (!wantsOffer(offer)) {
      skipped.off++;
      continue;
    }
    const code = validCode(offer?.code) ? offer.code : null;
    const [seen, digest, ksum, prev, ...reps] = await Promise.all([
      getDoc(`users/${uid}/home/seen`),
      code ? getDoc(`users/${uid}/digest/${code}`) : null,
      getDoc(`users/${uid}/kakomon_home/sum`),
      getDoc(`users/${uid}/today/${yesterday}`),
      ...CARD_SRC.map(({ src }) => getDoc(`users/${uid}/${src}/today`)),
    ]);
    const reports = Object.fromEntries(CARD_SRC.map(({ src }, i) => [src, reps[i]]));
    const acted = Object.keys(user?.act ?? {}).map((day) => ({ day }));
    const lastDay = lastActive([seen, digest?.home, digest?.kyotsu, ksum, prev, ...reps, ...acted]);
    if (!usedSince(lastDay, today)) {
      skipped.stale++;
      continue;
    }
    const box = code ? await getDoc(`users/${uid}/inbox/${code}`) : null;
    if (KY_ONLY) {
      // 今日の共テ専用の案がもうある人と、勉強ホームで今日の案をもう決めた人は作らない
      const [kyo, todayList] = await Promise.all([getDoc(`users/${uid}/kyoffer/today`), getDoc(`users/${uid}/today/${today}`)]);
      if ((kyo && kyo.day === today) || todayList?.off?.fix === true) {
        skipped.already++;
        continue;
      }
    } else if (box && box.day === today && MODE !== 'again') {
      skipped.already++;
      continue;
    }
    // 記録から数える（共テの直近の進み具合と、使ったことのある教材）
    const [mcard, sets, qDocs, tDocs, goal, days, lists] = await Promise.all([
      getDoc(`users/${uid}/mcard/main`),
      listDocs(`users/${uid}/kakoset`),
      listDocs(`users/${uid}/kakomon_q`),
      listDocs(`users/${uid}/kakomon_t`),
      getDoc(`users/${uid}/home/goal`),
      getDoc(`users/${uid}/home/days`),
      listDocs(`users/${uid}/today`),
    ]);
    // 前の日までの案への返事（○×）。×が続いた教材は間をあけ、さらに続けば出さない
    // 勉強ホームの案の返事（off）と共テ専用の案の返事（koff）の両方
    const replies = replyStats(lists.flatMap((d) => [{ day: d.id, off: d.data?.off }, { day: d.id, off: d.data?.koff }]), today);
    const blocked = blockedKeys(replies, today);
    const qs = qDocs.map((d) => d.data);
    const ts = tDocs.map((d) => d.data);
    const act = kyActivity(qs, ts, today);
    const kyEver = kyActivity(qs, ts, today, 3650);
    const used0 = usedMaterials({ reports, mcard, ksum, sets: sets.map((d) => d.data), kyEver }, today, Date.now());
    // 本人が選んだ「Claudeの案に入れてよいもの」（2026-12-15〜）。選んでいない教材は、使ったことがあっても要約・頼み方・答えから外す
    // 2026-12-16〜 まだ使っていない教材も、本人が選んだものは入れる（「今使ってない教材も入れていいよ」）。登録した教材（texts）とそのメモも渡す
    const pick = readPick(offer);
    const allBases = sets.map((d) => (typeof d.data?.name === 'string' ? setBase(d.data.name) : '')).filter(Boolean);
    // 年度の範囲（2026-12-16〜）のため、過去問セットの名前 → 大学と科目
    const km = pickKeys({
      decks: [...used0.decks.map((d) => d.label), ...used0.never],
      bases: allBases,
      ksum,
      texts: (pick?.texts ?? []).map((x) => x.n),
      cells: kakoCells(sets.map((d) => d.data)),
    });
    const mat = pickMaterials(used0, pick, km, { never: used0.never, allBases, ksum });
    const deny = pick
      ? (t) => {
          const k = materialKey(t, km);
          return !pickAllows(pick, k, km.bases) || !pickInRange(pick, k, t, km);
        }
      : null;
    const block = [...blocked.stop, ...blocked.rest];
    const raw = digestText(digest);
    let text = raw ? dropDenied(dropUntriedKako(raw, mat.sets.map((x) => x.base), block), pick, km) : '';
    if (!digest?.home?.text) {
      const snap = prev && Array.isArray(prev.snap) ? { day: yesterday, rows: prev.snap } : null;
      const fb = dropDenied(dropUntriedKako(fallbackDigest({ today, goal: goal?.text, kinds: days?.k, snap, ksum }), [], block), pick, km);
      text = text ? `${fb}\n\n${text}` : fb;
    }
    // 入れてよい教材が残らず、教材でない項目も入れない人には作らない
    const none = pick && !pick.free && !hasMaterial('', mat);
    if ((!hasMaterial(raw, used0) && !hasMaterial('', mat)) || none || (KY_ONLY && !mat.kyCands.length)) {
      skipped.empty++;
      continue;
    }
    if (text.length > 12000) text = text.slice(0, 12000) + '\n\n（以下省略）';
    const used = new Set(mat.decks.map((d) => d.label));
    const reply = replyText(replies, blocked);
    const pt = pickText(pick);
    if (pick) pickN++;
    targets.push({
      uid,
      code,
      box,
      cands: mat.kyCands,
      kyItems: [...(Array.isArray(ksum?.items) ? ksum.items : []), ...(mat.kyStart ?? [])],
      text: `${text}\n\n${factsText(act, mat)}${pt ? `\n\n${pt}` : ''}${reply ? `\n\n${reply}` : ''}`,
      focus: kyFocus(act),
      drop: used0.never.filter((l) => !used.has(l)),
      block,
      deny,
    });
    if (blocked.stop.length || blocked.rest.length) restN++;
  }
  const focusN = targets.filter((t) => t.focus).length;
  say(
    `- 前の日に使った人：${targets.length + skipped.already + skipped.empty}人（作る ${targets.length}人〔うち共テ中心 ${focusN}人〕／今日の案がもうある ${skipped.already}人／記録がまだない ${skipped.empty}人）`,
  );
  say(`- 作らない人：前の日に使っていない ${skipped.stale}人／「毎朝自動で受け取る」をオフ ${skipped.off}人`);
  if (restN) say(`- ×が続いた教材を今日は出さない人：${restN}人`);
  if (pickN) say(`- 「Claudeの案に入れてよいもの」を選んでいる人：${pickN}人`);

  const last = { day: today, made: 0, failed: 0, stopped: 0, targets: targets.length };
  if (!(LIMIT > 0)) {
    say('- 上限（CLAUDE_TOKEN_LIMIT）が決まっていないので、Claude は呼びませんでした。');
    last.stopped = targets.length;
    await save({ ...last, why: 'nolimit' });
    return;
  }
  if (!env.ANTHROPIC_API_KEY) {
    say('- Claude API の鍵（ANTHROPIC_API_KEY）がまだないので、Claude は呼びませんでした。');
    last.stopped = targets.length;
    await save({ ...last, why: 'nokey' });
    return;
  }

  const client = new Anthropic();
  for (const t of targets) {
    const req = {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: userPrompt(today, t.text, dayKind(today, t.text)) }],
    };
    let input;
    try {
      input = (await client.messages.countTokens({ model: req.model, system: req.system, messages: req.messages })).input_tokens;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw e;
      last.failed++;
      continue;
    }
    if (!fits(DRY ? est : usage.used, LIMIT, input, MAX_TOKENS)) {
      last.stopped = targets.length - last.made - last.failed;
      break;
    }
    if (DRY) {
      est += input + MAX_TOKENS;
      last.made++;
      continue;
    }
    try {
      const res = await client.messages.create(req);
      usage.used += usedTokens(res.usage);
      usage.calls++;
      const text = res.content.find((b) => b.type === 'text')?.text;
      const parsed = res.stop_reason === 'end_turn' && text ? JSON.parse(text) : null;
      const cap = DAY_CAP[dayKind(today, t.text)];
      const ky = parsed ? cleanKy(parsed, today, t.cands, cap, t.block) : null;
      const offer = parsed && !KY_ONLY ? cleanOffer(parsed, today, Math.max(60, cap - kyTotal(ky)), t.drop, t.block, t.deny) : null;
      if (ky) {
        // 行ごとに案を作ったときの回・解き直し（k・u・n）も書く。朝の後で候補が変わっても、共テ側が同じ回に当てられるように
        const its = kyIts(ky.items, t.kyItems);
        if (its) ky.its = its;
        await putDoc(`users/${t.uid}/kyoffer/today`, ky);
        kyN++;
      }
      if (KY_ONLY) {
        // 今日の勉強ホームの案に共テの行があれば外す（同じ共テの行を両方で選べないように。まだ決めていない人だけがここに来る）
        const b = t.box;
        if (ky && b && b.day === today && Array.isArray(b.items) && b.items.some((x) => typeof x === 'string' && isKyRow(x.trim()))) {
          const keep = b.items.map((x, i) => [x, i]).filter(([x]) => !(typeof x === 'string' && isKyRow(x.trim())));
          const next = { day: b.day, items: keep.map(([x]) => x) };
          if (Array.isArray(b.mins) && b.mins.length === b.items.length) next.mins = keep.map(([, i]) => b.mins[i]);
          if (typeof b.note === 'string' && b.note) next.note = b.note;
          await putDoc(`users/${t.uid}/inbox/${t.code}`, next);
        }
        if (ky) last.made++;
        else last.failed++;
      } else if (offer) {
        // 宛先（合言葉）がまだない人は、ここで作る（勉強ホームはそれを読んで案を出し、次からは要約も書く）
        let code = t.code;
        if (!code) {
          code = newCode((n) => randomBytes(n));
          await putCode(t.uid, code);
          newCodes++;
        }
        await putDoc(`users/${t.uid}/inbox/${code}`, offer);
        last.made++;
      } else if (ky) last.made++;
      else last.failed++;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        await save({ ...last, why: 'auth' });
        throw e;
      }
      last.failed++;
    }
    await save(last);
  }
  await save(last);
  say(
    DRY
      ? `- 試し（Claude は呼んでいません）：上限の中で作れる見込み ${last.made}人`
      : `- 作った ${last.made}人／うまくいかなかった ${last.failed}人${newCodes ? `（うち宛先を新しく作った ${newCodes}人）` : ''}／共テ専用の案 ${kyN}人`,
  );
  if (last.stopped) say(`- 上限に届きそうなので、${last.stopped}人の分は作らずに止めました。`);
  say(
    `- トークン（${PERIOD === 'month' ? `${period} の月` : 'これまでの合計'}）：${usage.used.toLocaleString('en-US')} / ${LIMIT.toLocaleString('en-US')}（残り ${leftPercent(usage.used, LIMIT)}%）`,
  );
}

main()
  .then(summary, (e) => {
    say(`- 止まりました：${e instanceof Anthropic.APIError ? `Claude API ${e.status}` : e.message}`);
    summary();
    process.exitCode = 1;
  });
