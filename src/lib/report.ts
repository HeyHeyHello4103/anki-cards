/**
 * AIに渡す学習記録（学習状況の画面の「AIに渡す学習記録」）。
 * ほかのAI（ChatGPT・Claude など）に貼れば読んで分かる Markdown の要約を作る。記録の取り込み用（設定の書き出し）とは別のもの。
 * 2026-12-09 本人の希望（「この教科何年分解いてて、この分野の正答率が何％、みたいな」）。
 * 共通テスト過去問演習のサイトにも同じボタンがある（あちらは共通テストの記録。こちらは暗記カードと過去問セット）。
 * ここは計算と文章だけ（画面・保存には触らない）。
 */
import { gridOf, latest, type Item, type KSet } from '../kakoset/logic';

export type CardRow = { name: string; total: number; learning: number; mature: number };
export type WeakSet = { name: string; cards: number };
export type CardPart = {
  /** 続けて学習した日数・これまでの回答数 */
  streak: number;
  allAnswers: number;
  /** 直近30日：学習した日・回答数・「できなかった」の数 */
  days30: number;
  n30: number;
  again30: number;
  rows: CardRow[];
  weak: WeakSet[];
};
export type HomeModel = {
  date: string;
  cards: CardPart;
  sets: KSet[];
  /** 過去問セットの問題（年度・大問の名前）。読めなかったときは空（そのときは数だけ書く） */
  byId: Map<string, Item>;
  /** 過去問セットを読めなかったとき */
  setsError?: string;
};

const pct = (a: number, n: number) => (n ? Math.round((a / n) * 100) + '%' : '—');
const cell = (s: string) => s.replace(/\|/g, '／').replace(/\n/g, ' ');

/** 年の並びを「2015〜2017、2019年」のように */
export function yearRange(ys: number[]): string {
  const u = [...new Set(ys.filter((y) => y > 0))].sort((a, b) => a - b);
  if (!u.length) return '';
  const parts: string[] = [];
  let s = u[0];
  let p = u[0];
  for (const y of [...u.slice(1), NaN]) {
    if (y === p + 1) {
      p = y;
      continue;
    }
    parts.push(s === p ? String(s) : `${s}〜${p}`);
    s = p = y;
  }
  return parts.join('、') + '年';
}

export type SetSummary = {
  name: string;
  full: number;
  done: number;
  total: number;
  /** 解いた大問のいちばん新しい点数の合計 */
  got: number;
  years: number[];
  allYears: number[];
  redo: number;
  /** 得点率の低い大問（5割未満、低い順） */
  low: { lab: string; r: number }[];
  last: string;
};

export function summarizeSet(set: KSet, byId: Map<string, Item>): SetSummary {
  const grid = gridOf(set, byId);
  let done = 0;
  let got = 0;
  let last = '';
  const years = new Set<number>();
  const low: { lab: string; r: number }[] = [];
  // 年度・大問が分からない問題（一覧を読めなかったとき）も数には入れる
  const known = new Set<string>();
  for (const r of grid.rows)
    for (const it of r.cells) {
      if (!it) continue;
      known.add(it.id);
      const l = latest(set, it.id);
      if (!l) continue;
      done++;
      got += l.p;
      years.add(r.y);
      if (l.d > last) last = l.d;
      const ratio = set.full ? l.p / set.full : 0;
      if (ratio < 0.5) low.push({ lab: `${r.key} ${it.lab}`, r: ratio });
    }
  for (const id of set.ids) {
    if (known.has(id)) continue;
    const l = latest(set, id);
    if (!l) continue;
    done++;
    got += l.p;
    if (l.d > last) last = l.d;
  }
  return {
    name: set.name,
    full: set.full,
    done,
    total: set.ids.length,
    got,
    years: [...years].sort((a, b) => a - b),
    allYears: [...new Set(grid.rows.map((r) => r.y))],
    redo: set.redo.filter((id) => set.ids.includes(id)).length,
    low: low.sort((a, b) => a.r - b.r),
    last,
  };
}

export function buildHomeReport(m: HomeModel): string {
  const o: string[] = [];
  const c = m.cards;
  o.push(`# 学習記録（勉強ホーム）${m.date} 時点`, '');
  o.push('暗記カード（間隔をあけて復習するカード）と、大学の過去問を自分で採点して記録する「過去問セット」の記録です。');
  o.push('', '## 暗記カード');
  if (!c.allAnswers && !c.rows.some((r) => r.learning + r.mature)) o.push('- まだ学習していません。');
  else {
    o.push(`- 続けて学習した日数：${c.streak}日`);
    o.push(`- 直近30日：${c.days30}日学習、回答 ${c.n30.toLocaleString()}回（そのうち「できなかった」 ${pct(c.again30, c.n30)}）`);
    o.push(`- これまでの回答：${c.allAnswers.toLocaleString()}回`);
    o.push('- 「定着」は記憶がおよそ3週間以上もつと見込まれるカード、「学習中」はそれ以外の学習したカードです。');
    o.push('', '| 科目 | カード | 定着 | 学習中 | まだ | 定着の割合 |', '|---|---|---|---|---|---|');
    for (const r of c.rows) o.push(`| ${cell(r.name)} | ${r.total} | ${r.mature} | ${r.learning} | ${r.total - r.mature - r.learning} | ${pct(r.mature, r.total)} |`);
    if (c.weak.length) o.push('', '- 覚えたあとで忘れたカードの多いセット：' + c.weak.slice(0, 5).map((w) => `${w.name}（${w.cards}枚）`).join('・'));
  }

  o.push('', '## 過去問セット（大学の過去問）');
  if (m.setsError) o.push(`- 読み込めませんでした（${m.setsError}）。`);
  else if (!m.sets.length) o.push('- まだセットがありません。');
  else {
    o.push('大問ごとに自分で点数を付けています。得点率は、解いた大問のいちばん新しい点数で数えています。');
    const ss = m.sets.map((s) => summarizeSet(s, m.byId));
    o.push('', '| セット | 解いた大問 | 解いた年度 | 平均得点率 | 「もう一度解く」の印 | 最後に解いた日 |', '|---|---|---|---|---|---|');
    for (const s of ss)
      o.push(
        `| ${cell(s.name)}（大問1つ${s.full}点満点） | ${s.done} / ${s.total} | ${s.years.length ? `${s.years.length}年分 / ${s.allYears.length}年分（${yearRange(s.years)}）` : s.done ? '—' : `0年分 / ${s.allYears.length}年分`} | ${s.done ? pct(s.got, s.done * s.full) : '—'} | ${s.redo} | ${s.last || '—'} |`,
      );
    const lows = ss.filter((s) => s.low.length);
    if (lows.length) {
      o.push('', '得点率が5割に届かなかった大問（低い順、セットごとに5つまで）：');
      for (const s of lows) o.push(`- ${s.name}：` + s.low.slice(0, 5).map((x) => `${x.lab}（${Math.round(x.r * 100)}%）`).join('・'));
    }
  }
  return o.join('\n') + '\n';
}
