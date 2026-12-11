// まちがいカード（docs/MACHIGAI.md）の下書きを作るときに使う、機械で確かめられる部分。
// tools/machigai.mjs と tests/machigai.test.ts が使う。
//
// 機械で見るのは「形」と「よくある変なカードの印」だけ。答えが1つに決まるか・元の解説と食い違わないかは、
// 作る AI が自分で解き直して確かめ、確かめたことを下書きの chk に書く（docs/MACHIGAI.md「カードの決まり」）。

/** Firestore の REST（documents の一覧）を依頼の一覧に。古い順 */
export function fromRest(json) {
  const val = (v) => {
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('timestampValue' in v) return v.timestampValue;
    return null;
  };
  return (json.documents || [])
    .map((d) => {
      const r = { id: d.name.split('/').pop() };
      for (const [k, v] of Object.entries(d.fields || {})) r[k] = val(v);
      return r;
    })
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** 設問 id（g2019m-1-1 など）から回の id */
export const eidOf = (qid) => String(qid).split('-')[0];

/** まだ下書きがない依頼 */
export function pending(reqs, drafts) {
  return reqs.filter((r) => !(drafts.drafts || {})[r.id]);
}

const MAXQ = 120;
const MAXA = 40;
const MAXN = 160;

/**
 * 1枚のカードの機械で分かる誤り（あれば文の配列）。
 * 空なら通る。通っても、答えが1つに決まるかは AI が確かめる。
 */
export function lintCard(c) {
  const e = [];
  const q = String(c.q ?? '').trim();
  const a = String(c.a ?? '').trim();
  // 末尾の（…）の注は問いの形を見るときに外す（例：「何種類？（シス・トランスを区別する）」）
  const qb = q.replace(/[（(][^（）()]*[)）]$/, '').trim();
  // 「大きい？小さい？」のように、短い2つから選ぶ問い
  // （2つ目が「どこ」「何」などの問いなら、2つのことを聞いているので選ぶ問いではない）
  const last = (qb.match(/[?？]([^?？]{1,8})[?？]$/) || [])[1];
  const pair = !!last && !/どこ|何|なぜ|いつ|だれ|誰|どう|どの|いくつ/.test(last);
  if (!q) e.push('表が空');
  if (!a) e.push('裏が空');
  if (q.length > MAXQ) e.push(`表が長い（${q.length}字。${MAXQ}字まで）`);
  if (a.length > MAXA) e.push(`裏が長い（${a.length}字。${MAXA}字まで。説明は補足へ）`);
  if (c.n && String(c.n).length > MAXN) e.push(`補足が長い（${String(c.n).length}字。${MAXN}字まで）`);
  // 問題を見ないと答えられない問い（選択肢の番号・記号、図や表、本文を指す）
  if (/[①-⑳]|[（(][アイウエオカキクケコ][)）]|選択肢|次の(図|表|文|うち)|上の(図|表|文)|本文|問題文|下線部/.test(q)) e.push('表が元の問題を見ないと答えられない（選択肢の番号・図・本文を指している）');
  if (/[①-⑳]/.test(a)) e.push('裏が選択肢の番号になっている');
  // 答えが表にそのまま書いてある
  // （「AかBか」「どれ・どちら」のように、選ぶ問いは除く）
  const choose = pair || /か[、,].+か|どちら|どれ|どの|・.+の(うち|中)|と.+のうち/.test(q);
  if (a.length >= 2 && q.includes(a) && !choose) e.push('裏の答えが表にそのまま書いてある');
  // 2つ以上のことを聞いている／答えがぼやける
  if ((qb.match(/[?？]/g) || []).length > (pair ? 2 : 1)) e.push('表で2つ以上のことを聞いている（1枚1つ）');
  if (/など$|等$|…$|いろいろ|さまざま/.test(a)) e.push('裏が「など」で終わる・ぼやけている（答えを1つに決める）');
  // 化学反応式の → はよい（かな・漢字を含む答えの → だけを止める）
  if (/→/.test(a) && /[ぁ-んァ-ヶ一-龯]/.test(a)) e.push('裏に推論の矢印がある（根拠の文の丸写し。答えだけにして、流れは補足へ）');
  // 表が問いになっていない
  if (!/[?？]$|は$|とは$|せよ。?$|か。?$|何$|答えよ。?$|書け。?$|どれ$|どちら$|いくつ$|〔　〕|（　）|\(　\)|［　］/.test(qb)) e.push('表が問いの形で終わっていない（？などで終える）');
  return e;
}

/** 下書き1件の誤り */
export function lintDraft(id, d) {
  const e = [];
  if (!d || typeof d !== 'object') return [`${id}: 下書きの形が違う`];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.at || '')) e.push(`${id}: at は YYYY-MM-DD`);
  if (!Array.isArray(d.cards)) return [...e, `${id}: cards がない`];
  if (d.cards.length > 3) e.push(`${id}: カードは1件の根拠につき3枚まで`);
  if (!d.cards.length && !d.why) e.push(`${id}: カードにしないときは why に理由を書く`);
  if (d.cards.length && !String(d.chk || '').trim()) e.push(`${id}: chk（確かめたこと：別の答えがないか・元の解説と食い違わないか）がない`);
  const seen = new Set();
  d.cards.forEach((c, i) => {
    for (const x of lintCard(c)) e.push(`${id} の ${i + 1}枚目: ${x}`);
    const k = String(c.q).trim();
    if (seen.has(k)) e.push(`${id} の ${i + 1}枚目: 同じ表が2枚`);
    seen.add(k);
  });
  return e;
}

/** 下書きを足す。古い下書き（keepDays 日より前）は消す（済んでいなくても、そのころには本人が見ている） */
export function mergeDrafts(base, add, today, keepDays = 90) {
  const out = { v: 1, at: today, drafts: {} };
  const lim = new Date(today + 'T00:00:00Z');
  lim.setUTCDate(lim.getUTCDate() - keepDays);
  const cut = lim.toISOString().slice(0, 10);
  for (const [id, d] of Object.entries(base.drafts || {})) if (d.at >= cut) out.drafts[id] = d;
  for (const [id, d] of Object.entries(add)) out.drafts[id] = d;
  return out;
}
