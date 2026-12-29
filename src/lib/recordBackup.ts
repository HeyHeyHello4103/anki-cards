/**
 * 全員分の記録のバックアップ（管理 → 学習状況 の「記録のバックアップ」。docs/BACKUP.md）。
 * 本人の希望・2026-12-29「全員分のをバックアップして『いかなるデータも絶対消えない』を徹底する」。
 *
 * - 読むだけ。Firestore には何も書かない・消さない（ここは読み方（Reader）を受け取って組み立てるだけ）
 * - 1つでも読めなければ全体を失敗にする（欠けたファイルを「取れた」としない）
 * - できたファイルを読み直し、読んだ文書の数・中身と同じことを確かめてから渡す
 */

export type Data = Record<string, unknown>;
/** 文書の id → 中身 */
export type Docs = Record<string, Data>;

/**
 * users/{uid}/ の下の、記録の入る場所。増やしたらここにも足す（tests/record-backup.test.ts が、コードの中の置き場と照らす）。
 * 上から 単語帳4ページとまちがいカード・勉強ホーム（今日やること・入口の並びなど）・旧暗記カード・共通テスト過去問演習
 */
export const REC_SUBS = [
  'wabun', 'kobun330', 'chiri', 'ichimon', 'mcard',
  'today', 'home', 'listen', 'kakoset', 'kakoset_ink',
  'states', 'oldcards',
  'kakomon_home', 'kakomon_q', 'kakomon_t', 'kakomon_dr', 'kakomon_ink',
] as const;
/** バックアップに入れないもの：毎朝の案の受け渡し（合言葉で読み書きする。記録ではない） */
export const SKIP_SUBS = ['inbox', 'digest', 'kyoffer'] as const;
/** 利用者の下にないもの（名簿・要望・訂正の報告・使った量・旧暗記カード） */
export const SITE_COLS = ['members', 'youbou', 'kakomon_teisei', 'stats', 'catalog', 'cards'] as const;

/** 記録ではない文書（カードの鍵・毎朝の案の合言葉）は入れない */
export const isSecret = (sub: string, id: string): boolean => id === 'key' || (sub === 'home' && id === 'offer');

export interface Person {
  uid: string;
  name: string;
  email: string;
  /** users/{uid} の文書そのもの（なければ null） */
  user: Data | null;
}

export interface Reader {
  people: () => Promise<Person[]>;
  docs: (uid: string, sub: string) => Promise<Docs>;
  site: (col: string) => Promise<Docs>;
}

export interface Totals {
  people: number;
  /** 記録が1件もなかった人数 */
  empty: number;
  /** 利用者の下の文書の数 */
  docs: number;
  /** 単語帳4ページの記録（カードと、答えごとの記録）の件数 */
  cards: number;
}

export interface BackupFile {
  blob: Blob;
  name: string;
  totals: Totals;
}

const CARD_SUBS = ['wabun', 'kobun330', 'chiri', 'ichimon'];

/** 1人分の、単語帳の記録の件数 */
export function cardCount(subs: Record<string, Docs>): number {
  let n = 0;
  for (const s of CARD_SUBS) for (const d of Object.values(subs[s] ?? {})) if (d.cards && typeof d.cards === 'object') n += Object.keys(d.cards).length;
  return n;
}

const docCount = (subs: Record<string, Docs>) => Object.values(subs).reduce((n, d) => n + Object.keys(d).length, 0);

/** 失敗したら少し待って読み直す（3回まで）。それでもだめなら、そのまま失敗にする */
export async function retry<T>(f: () => Promise<T>, wait = 1500, times = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= times) throw e;
      await new Promise((r) => setTimeout(r, wait * i));
    }
  }
}

const stamp = (t: number) => {
  const d = new Date(t + 9 * 3_600_000).toISOString(); // 日本時間
  return d.slice(0, 10).replace(/-/g, '') + '-' + d.slice(11, 16).replace(':', '');
};

/** 文字列の指紋（FNV-1a 32bit）。書いた行と読み直した行が同じかを、全文を持ち続けずに確かめる */
const print = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return s.length + ':' + (h >>> 0);
};

/**
 * 全員分を読んで1つのファイルにする。1行目が見出し、2行目からは1人1行、最後の行が合計（全体で1つの JSON）。
 * 1人ずつ Blob にしてつなぐ（全員分を1つの文字列にすると、手書きのぶんで端末の限りを超えるため）
 */
export async function makeBackup(r: Reader, now: number, onStep?: (done: number, all: number) => void, wait?: number): Promise<BackupFile> {
  const people = await retry(r.people, wait);
  if (!people.length) throw new Error('利用者が1人も読めませんでした');
  onStep?.(0, people.length);
  const site: Record<string, Docs> = {};
  for (const c of SITE_COLS) site[c] = await retry(() => r.site(c), wait);
  const parts: Blob[] = [new Blob([JSON.stringify({ app: 'benkyo-home-backup', v: 1, at: now, site }).slice(0, -1) + ',"users":{\n'])];
  const totals: Totals = { people: people.length, empty: 0, docs: 0, cards: 0 };
  const prints: string[] = [];
  for (const [i, p] of people.entries()) {
    const subs: Record<string, Docs> = {};
    await Promise.all(
      REC_SUBS.map(async (sub) => {
        const all = await retry(() => r.docs(p.uid, sub), wait);
        const keep = Object.fromEntries(Object.entries(all).filter(([id]) => !isSecret(sub, id)));
        if (Object.keys(keep).length) subs[sub] = keep;
      }),
    );
    const n = docCount(subs);
    totals.docs += n;
    totals.cards += cardCount(subs);
    if (!n) totals.empty++;
    const line = JSON.stringify(p.uid) + ':' + JSON.stringify({ name: p.name, email: p.email, user: p.user, subs });
    prints.push(print(line));
    parts.push(new Blob([line + (i < people.length - 1 ? ',\n' : '\n')]));
    onStep?.(i + 1, people.length);
  }
  parts.push(new Blob([`},"totals":${JSON.stringify(totals)}}\n`]));
  const blob = new Blob(parts, { type: 'application/json' });
  await checkFile(blob, prints, totals);
  return { blob, name: `kiroku-backup-${stamp(now)}.json`, totals };
}

/** できたファイルを1行ずつ読み直し、人数・文書・記録の数と中身が、読んだときと同じかを確かめる */
export async function checkFile(blob: Blob, prints: string[], totals: Totals): Promise<void> {
  const bad = () => new Error('できたファイルが、読んだ中身と違いました。もう一度取ってください');
  const reader = blob.stream().getReader();
  const dec = new TextDecoder();
  let held: string[] = [];
  let line = 0;
  let docs = 0;
  let cards = 0;
  const one = (s: string) => {
    if (line >= 1 && line <= prints.length) {
      const text = s.replace(/,$/, '');
      if (print(text) !== prints[line - 1]) throw bad();
      const o = Object.values(JSON.parse('{' + text + '}') as Record<string, { subs: Record<string, Docs> }>)[0];
      docs += docCount(o.subs);
      cards += cardCount(o.subs);
    }
    line++;
  };
  for (;;) {
    const { done, value } = await reader.read();
    const bits = (value ? dec.decode(value, { stream: true }) : dec.decode()).split('\n');
    for (const [i, b] of bits.entries()) {
      held.push(b);
      if (i < bits.length - 1) {
        one(held.join(''));
        held = [];
      }
    }
    if (done) break;
  }
  if (held.join('') || line !== prints.length + 2 || docs !== totals.docs || cards !== totals.cards) throw bad();
}
