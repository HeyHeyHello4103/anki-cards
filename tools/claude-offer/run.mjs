// 毎朝の「Claudeの案」を、オンにした利用者の分だけサーバー側で作る（docs/CLAUDE-OFFER.md）。
// .github/workflows/claude-offer.yml から動く。リポジトリは公開なので、ログには uid・要約・案の中身を出さない（数だけ）。
//
// 環境変数：
//   GCP_TOKEN            … Google Cloud の短い期限の証明書（Workload Identity 連携でもらう。サービスアカウント claude-offer）
//   ANTHROPIC_API_KEY    … Claude API の鍵（GitHub の Secrets）
//   CLAUDE_TOKEN_LIMIT   … 使ってよいトークンの上限（GitHub の Variables）。ないときは Claude を呼ばない
//   CLAUDE_TOKEN_PERIOD  … month（初めの値。月ごとに0から）／total（区切らない）
//   CLAUDE_MODEL         … 使うモデル（初めの値 claude-opus-5-5）
//   MODE                 … run（ふつう）／dry（Claude を呼ばず、作る人数と見積もりだけ）／again（今日の案がもうある人も作り直す。手動だけ）
import { appendFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import {
  SCHEMA,
  SYSTEM,
  cleanOffer,
  DAY_CAP,
  dayKind,
  fits,
  fromFields,
  leftPercent,
  periodKey,
  pickDigest,
  startUsage,
  studyDay,
  toFields,
  userPrompt,
  usedTokens,
} from './core.mjs';

const BASE = process.env.FIRESTORE_BASE || 'https://firestore.googleapis.com/v1/projects/anki-cards-81b14/databases/(default)/documents';
const MAX_TOKENS = 3000;
const env = process.env;
const MODE = env.MODE === 'dry' ? 'dry' : env.MODE === 'again' ? 'again' : 'run';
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

async function listUids() {
  const out = [];
  let token = '';
  do {
    const q = `users?showMissing=true&pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
    const d = await fs('GET', q);
    for (const doc of d?.documents ?? []) out.push(doc.name.split('/').pop());
    token = d?.nextPageToken ?? '';
  } while (token);
  return out;
}

async function main() {
  const today = studyDay(Date.now());
  const period = periodKey(PERIOD, today);
  say(`## Claudeの案（${today}）`);
  if (!env.GCP_TOKEN) throw new Error('Google Cloud に入れませんでした');

  const statsPath = 'stats/claude-offer';
  const usage = startUsage(await getDoc(statsPath), period, LIMIT, PERIOD);
  // 試し（dry）のときは記録を変えない
  const save = (last) => (MODE === 'dry' ? Promise.resolve() : putDoc(statsPath, { ...usage, model: MODEL, at: Date.now(), last }));
  let est = usage.used;

  const targets = [];
  const skipped = { off: 0, nodigest: 0, stale: 0, already: 0 };
  for (const uid of await listUids()) {
    const offer = await getDoc(`users/${uid}/home/offer`);
    if (!offer || offer.auto !== true) {
      skipped.off++;
      continue;
    }
    const pick = pickDigest(offer, await getDoc(`users/${uid}/digest/${offer.code}`), today);
    if (pick.skip) {
      skipped[pick.skip]++;
      continue;
    }
    const box = await getDoc(`users/${uid}/inbox/${pick.code}`);
    if (box && box.day === today && MODE !== 'again') {
      skipped.already++;
      continue;
    }
    targets.push({ uid, ...pick });
  }
  const on = targets.length + skipped.nodigest + skipped.stale + skipped.already;
  say(`- オンにしている人：${on}人（作る ${targets.length}人／今日の案がもうある ${skipped.already}人／この1週間使っていない ${skipped.stale}人／要約がまだない ${skipped.nodigest}人）`);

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
    if (!fits(MODE === 'dry' ? est : usage.used, LIMIT, input, MAX_TOKENS)) {
      last.stopped = targets.length - last.made - last.failed;
      break;
    }
    if (MODE === 'dry') {
      est += input + MAX_TOKENS;
      last.made++;
      continue;
    }
    try {
      const res = await client.messages.create(req);
      usage.used += usedTokens(res.usage);
      usage.calls++;
      const text = res.content.find((b) => b.type === 'text')?.text;
      const offer = res.stop_reason === 'end_turn' && text ? cleanOffer(JSON.parse(text), today, DAY_CAP[dayKind(today, t.text)]) : null;
      if (offer) {
        await putDoc(`users/${t.uid}/inbox/${t.code}`, offer);
        last.made++;
      } else last.failed++;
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
    MODE === 'dry'
      ? `- 試し（Claude は呼んでいません）：上限の中で作れる見込み ${last.made}人`
      : `- 作った ${last.made}人／うまくいかなかった ${last.failed}人`,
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
