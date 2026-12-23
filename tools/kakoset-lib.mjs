// 過去問セット（#/sets。docs/KAKOSET.md）が使う一覧と類題を、受験の羅針盤のデータから作る道具。
// tools/rashinban-sync.mjs の sets（と build の最後）から使う。ここは鍵や暗号を扱わない（中身の計算だけ）。

/** 羅針盤の「内容」（content）から大学の名前を出す（例：東大過去問 → 東大） */
export function univOf(content) {
  return String(content || '')
    .replace(/過去問.*$/, '')
    .trim();
}

/** 過去問セットに入れるもの：大学の過去問だけ。共通テストは共通テスト過去問演習のサイトにあるので外す（本人の希望・2026-12-06） */
export function isTarget(it) {
  return !/共通テスト/.test(String(it.content || '')) && univOf(it.content) !== '';
}

const ROMAN = { Ⅰ: 1, Ⅱ: 2, Ⅲ: 3, Ⅳ: 4, Ⅴ: 5, Ⅵ: 6, Ⅶ: 7, Ⅷ: 8, Ⅸ: 9, Ⅹ: 10 };
const half = (s) => String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 大問の書き方（第2問・〔3〕・問題Ⅱ・〔Ⅳ〕など）から番号を出す。読めなければ 0 */
export function daiNumber(label) {
  const s = half(label);
  const d = s.match(/\d+/);
  if (d) return Number(d[0]);
  const r = s.match(/[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]/);
  return r ? ROMAN[r[0]] : 0;
}

const TITLE_RE = /^(\S+)\s+(\d{4})\s+(?:(理系[甲乙])[\s　]+)?(\S+?)[\s　]+([\s\S]*)$/;

/**
 * 同じ年度に問題冊子が2つある大学（京大数学 2007〜2010 の理系甲・理系乙。どちらも第1問〜第6問）。
 * 表は「年度×大問の番号」なので、番号が重ならないように理系甲を7番からにする（理系乙はほかの年度と同じ1〜6番）。
 * 画面に出すのは番号ではなく lab（「理系甲 第1問」）。
 */
const BOOKLET_SHIFT = { 理系乙: 0, 理系甲: 6 };

/**
 * 最後の大問が「(A)・(B) のどちらか一方を選ぶ」形の年度（名大数学 2007〜2009 の第4問。2007 は (a)・(b)。
 * 九大化学 2007 の〔7A〕・〔7B〕、2008・2009 の〔6A〕・〔6B〕、2014 の〔5A〕・〔5B〕）。
 * 番号が重ならないように、(A) はそのまま、(B) は次の番号（名大なら5番）にする。画面に出すのは lab（「第4問(B)」）。
 */
const CHOICE_B = /^(?:第\d+問[(（][bB][)）]|〔\d+[bB]〕)$/;

/**
 * 羅針盤の1件（index.json の items の1つ）から、セットを作るのに使う形を出す。
 * 題名は「大学 年度 大問　内容」（例：京大 2007 問題Ⅰ　アルミニウムの製錬と…）。冊子が2つある年度は「京大 2008 理系甲 第1問　…」、
 * 選択問題は「名大 2008 第4問(B)　…」「九大 2008 〔6B〕　…」。読めなければ Error を投げる。
 */
export function parseEntry(it) {
  const id = String(it.id || '');
  if (!/^[A-Za-z0-9-]{1,40}$/.test(id)) throw new Error(`id の形が違います: ${id}`);
  const u = univOf(it.content);
  if (!u) throw new Error(`大学が読めません: ${id}（content: ${it.content}）`);
  const s = String(it.subject || '').trim();
  if (!s) throw new Error(`科目がありません: ${id}`);
  const m = String(it.title || '').match(TITLE_RE);
  if (!m) throw new Error(`題名が「大学 年度 大問　内容」の形ではありません: ${id}（${String(it.title).slice(0, 40)}）`);
  const y = Number(m[2]);
  if (y < 1950 || y > 2100) throw new Error(`年度が読めません: ${id}`);
  const d = daiNumber(m[4]);
  if (!d) throw new Error(`大問の番号が読めません: ${id}（${m[4]}）`);
  const book = m[3];
  return { id, u, s, y, n: d + (book ? BOOKLET_SHIFT[book] : 0) + (CHOICE_B.test(m[4]) ? 1 : 0), lab: book ? `${book} ${m[4]}` : m[4], t: m[5].trim() };
}

/* ---------- 設問（設問別の ○×。本人の希望・2026-12-06） ---------- */

const zen = (s) => String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
const cleanLabel = (s) =>
  zen(s)
    .replace(/\\\(|\\\)|\\boldsymbol\{|\\mathbf\{|[{}]/g, '')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/\s+/g, ' ')
    .trim();

/** 「設問ごとの整理」などの、行の初めの太字（**問1**・**II(1)**・\\(\\boldsymbol{I}\\)）を設問として拾う */
export function labelsFromList(text) {
  const out = [];
  for (const l of String(text || '').split('\n')) {
    const m = l.match(/^\*\*(.+?)\*\*/) || l.match(/^\\\(\\boldsymbol\{([^}]+)\}\\\)/);
    if (!m) continue;
    const lab = cleanLabel(m[1]);
    if (lab && lab.length <= 16 && !out.includes(lab)) out.push(lab);
  }
  return out;
}

/** 問題文の行の初めの「問1」「(1)」を設問として拾う（整理がない問題のため） */
export function labelsFromProblem(text) {
  const out = [];
  const re = /(?:^|\n)[\s　]*(?:\*\*)?(問[\s　]*[0-9０-９]+|[(（][0-9０-９]+[)）])/g;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const lab = cleanLabel(m[1]).replace(/^問 /, '問');
    if (!out.includes(lab)) out.push(lab);
  }
  return out;
}

/** 1題の設問の名前の並び。見つからなければ空（画面では「全体」1つで ○× を付ける） */
export function questionsOf(sections) {
  const secs = Array.isArray(sections) ? sections : [];
  for (const re of [/設問ごとの整理/, /設問ごとの難易度/, /解法プロセス/]) {
    const x = secs.find((s) => re.test(String(s.label || '')));
    const q = x ? labelsFromList(x.text) : [];
    if (q.length) return q;
  }
  return labelsFromProblem(
    secs
      .filter((s) => /^問題/.test(String(s.label || '')))
      .map((s) => s.text)
      .join('\n'),
  );
}

/* ---------- 類題（AI は使わない。言葉の重なり） ---------- */

/** 類題を出す大問：東大・京大の物理・化学（本人の希望・2026-12-06） */
export const SIM_UNIVS = ['東大', '京大'];
export const SIM_SUBJECTS = ['物理', '化学'];
export const isSimSource = (e) => SIM_UNIVS.includes(e.u) && SIM_SUBJECTS.includes(e.s);
/** 1問に覚えておく類題の数 */
export const SIM_KEEP = 8;

/** 数式の書き方や記号・数字を除いて、文字の2文字ずつ（2-gram）に分ける */
export function grams(text) {
  const clean = String(text || '')
    .replace(/\\(ce|mathrm|text|frac|dfrac|left|right|times|cdot|sqrt|quad)\b/g, ' ')
    .replace(/[\\{}$^_]/g, ' ')
    .replace(/[0-9０-９\s　、。，．・：；「」『』（）()［］[\]〔〕*#\-—=+,.!?！？<>/|~`'"]/g, ' ');
  const out = [];
  for (const w of clean.split(/ +/)) for (let i = 0; i + 2 <= w.length; i++) out.push(w.slice(i, i + 2));
  return out;
}

/** 類題を探すための文：内容（題名の後半）とキーワードを重くし、分析と問題文の初めを足す */
export function simText(entry, keywords, sections) {
  const pick = (re) =>
    (sections || [])
      .filter((x) => re.test(String(x.label || '')))
      .map((x) => String(x.text || ''))
      .join(' ');
  const kw = (keywords || []).join(' ');
  return [entry.t, entry.t, entry.t, kw, kw, pick(/分析/), pick(/^問題/).slice(0, 3000)].join(' ');
}

/**
 * docs: [{ e: parseEntry の結果, an: 分析があるか, text: simText }]
 * 東大・京大の物理・化学の大問ごとに、同じ科目で分析のある問題（大学は問わない）から近い順に SIM_KEEP 個。
 * 返り値：{ [id]: [[類題の id, 近さ(0〜1、小数2けた)], ...] }
 */
export function buildSim(docs) {
  const N = docs.length;
  const df = new Map();
  const tfs = docs.map((d) => {
    const c = new Map();
    for (const g of grams(d.text)) c.set(g, (c.get(g) || 0) + 1);
    for (const g of c.keys()) df.set(g, (df.get(g) || 0) + 1);
    return c;
  });
  const vecs = tfs.map((c) => {
    const v = new Map();
    let n = 0;
    for (const [g, x] of c) {
      const w = (1 + Math.log(x)) * Math.log(N / df.get(g));
      if (w > 0) {
        v.set(g, w);
        n += w * w;
      }
    }
    n = Math.sqrt(n) || 1;
    for (const [g, w] of v) v.set(g, w / n);
    return v;
  });
  const cos = (a, b) => {
    const [s, l] = a.size < b.size ? [a, b] : [b, a];
    let t = 0;
    for (const [g, w] of s) {
      const x = l.get(g);
      if (x) t += w * x;
    }
    return t;
  };
  const out = {};
  docs.forEach((d, i) => {
    if (!isSimSource(d.e)) return;
    const list = [];
    docs.forEach((o, j) => {
      if (i === j || !o.an || o.e.s !== d.e.s) return;
      list.push([o.e.id, cos(vecs[i], vecs[j])]);
    });
    list.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    out[d.e.id] = list.slice(0, SIM_KEEP).map(([id, x]) => [id, Math.round(x * 100) / 100]);
  });
  return out;
}
