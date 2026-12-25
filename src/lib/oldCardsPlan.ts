/**
 * 旧暗記カード本体（catalog/main・cards/*・users/{uid}/states/*・users/{uid} の act と sum）の片付けの計算部分。
 * Firestore にはさわらない（読み書きは src/lib/oldCards.ts）。本人の希望で片付ける（2026-12-12）。
 *
 * バックアップは管理者本人の users/{uid}/oldcards/ に置く（ルールは users/{uid}/** のまま：本人が読み書き、管理者が読む）。
 * - catalog … catalog/main の中身そのまま
 * - card_{チャンクID} … cards/{チャンクID} の中身そのまま
 * - state_{チャンクID} … users/{uid}/states/{チャンクID} の中身そのまま
 * - user … users/{uid} の act と sum だけ（settings・email・name は消さないので入れない。settings.examDate はまちがいカードが読む）
 * - meta … いつ取ったか・何件か。中身を読み直して元と同じだと確かめてから最後に書く
 */
export type Data = Record<string, unknown>;

export type OldSnapshot = {
  catalog: Data | null;
  cards: Record<string, Data>;
  states: Record<string, Data>;
  user: Data;
};

export type OldMeta = {
  at: number;
  cards: string[];
  states: string[];
  cardCount: number;
  stateCount: number;
  answers: number;
  deletedAt?: number;
  restoredAt?: number;
};

export const BACKUP_COL = 'oldcards';
const CARD = 'card_';
const STATE = 'state_';

export const EMPTY_SNAPSHOT: OldSnapshot = { catalog: null, cards: {}, states: {}, user: {} };

/** users/{uid} の中身から、旧カードのものだけ（act・sum）を取り出す */
export function oldUserFields(u: Data | undefined): Data {
  const out: Data = {};
  if (u && u.act !== undefined) out.act = u.act;
  if (u && u.sum !== undefined) out.sum = u.sum;
  return out;
}

/** バックアップに書く文書（meta 以外）。[文書ID, 中身] */
export function backupDocs(s: OldSnapshot): [string, Data][] {
  const out: [string, Data][] = [];
  if (s.catalog) out.push(['catalog', s.catalog]);
  for (const id of Object.keys(s.cards).sort()) out.push([CARD + id, s.cards[id]]);
  for (const id of Object.keys(s.states).sort()) out.push([STATE + id, s.states[id]]);
  out.push(['user', s.user]);
  return out;
}

/** バックアップの文書を読み戻す */
export function splitBackup(docs: [string, Data][]): { meta: OldMeta | null; snap: OldSnapshot } {
  const snap: OldSnapshot = { catalog: null, cards: {}, states: {}, user: {} };
  let meta: OldMeta | null = null;
  for (const [id, d] of docs) {
    if (id === 'meta') meta = readMeta(d);
    else if (id === 'catalog') snap.catalog = d;
    else if (id === 'user') snap.user = oldUserFields(d);
    else if (id.startsWith(CARD)) snap.cards[id.slice(CARD.length)] = d;
    else if (id.startsWith(STATE)) snap.states[id.slice(STATE.length)] = d;
  }
  return { meta, snap };
}

function readMeta(d: Data): OldMeta | null {
  if (typeof d.at !== 'number' || !Array.isArray(d.cards) || !Array.isArray(d.states)) return null;
  const m: OldMeta = {
    at: d.at,
    cards: d.cards.filter((x): x is string => typeof x === 'string'),
    states: d.states.filter((x): x is string => typeof x === 'string'),
    cardCount: typeof d.cardCount === 'number' ? d.cardCount : 0,
    stateCount: typeof d.stateCount === 'number' ? d.stateCount : 0,
    answers: typeof d.answers === 'number' ? d.answers : 0,
  };
  if (typeof d.deletedAt === 'number') m.deletedAt = d.deletedAt;
  if (typeof d.restoredAt === 'number') m.restoredAt = d.restoredAt;
  return m;
}

/** カードの枚数（各チャンクの c の長さの合計） */
export function countCards(s: OldSnapshot): number {
  let n = 0;
  for (const ch of Object.values(s.cards)) if (Array.isArray(ch.c)) n += ch.c.length;
  return n;
}

/** 学習状態の件数（各チャンクの c のキーの数の合計） */
export function countStates(s: OldSnapshot): number {
  let n = 0;
  for (const st of Object.values(s.states)) if (st.c && typeof st.c === 'object') n += Object.keys(st.c).length;
  return n;
}

/** 総回答数（users/{uid}.sum.total） */
export function countAnswers(s: OldSnapshot): number {
  const sum = s.user.sum as { total?: unknown } | undefined;
  return sum && typeof sum.total === 'number' ? sum.total : 0;
}

/** 旧カードのデータが何も残っていないか */
export function isEmptySnapshot(s: OldSnapshot): boolean {
  return !s.catalog && Object.keys(s.cards).length === 0 && Object.keys(s.states).length === 0 && Object.keys(s.user).length === 0;
}

export function makeMeta(s: OldSnapshot, at: number): OldMeta {
  return {
    at,
    cards: Object.keys(s.cards).sort(),
    states: Object.keys(s.states).sort(),
    cardCount: countCards(s),
    stateCount: countStates(s),
    answers: countAnswers(s),
  };
}

/** キーの順に左右されない文字列（同じ中身かを比べるため） */
export function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'undefined';
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  const o = v as Data;
  return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
}

/** 2つの写しがまったく同じか */
export function sameSnapshot(a: OldSnapshot, b: OldSnapshot): boolean {
  return stable(a) === stable(b);
}

/** バックアップのファイル（JSON）の中身 */
export function backupFile(meta: OldMeta, s: OldSnapshot): string {
  return JSON.stringify({ kind: 'anki-cards-oldcards-backup', v: 1, meta, data: s });
}

/**
 * 管理の「旧暗記カード」を開いたときに出す分だけの見出し（2026-12-22）。中身（cards/* やバックアップ全部）は読まずに分かるものだけ。
 * 前は開くたびに旧カード全部とバックアップ全部をサーバーから読み直していた。中身はバックアップを取る・消す・戻す・保存するときに読む。
 * - cardCount … catalog/main の total（カードの枚数）
 * - chunks … cards/* の文書の数（数えるだけで中身は読まない）
 * - answers … users/{uid}.sum.total（総回答）
 * - meta … バックアップの meta（なければ null）
 */
export type OldLight = { hasOld: boolean; cardCount: number; chunks: number; answers: number; meta: OldMeta | null };

export function makeLight(catalog: Data | null, chunks: number, user: Data | undefined, meta: Data | null): OldLight {
  const total = catalog?.total;
  return {
    hasOld: !!catalog || chunks > 0,
    cardCount: typeof total === 'number' ? total : 0,
    chunks,
    answers: countAnswers({ ...EMPTY_SNAPSHOT, user: oldUserFields(user) }),
    meta: meta ? readMeta(meta) : null,
  };
}

/**
 * 1 バックアップの見出し。
 * - none … まだ取っていない（または消したあと）
 * - taken … 取ってあり、文書の数と総回答がいまと同じ。中身までいまと同じかは、消すときに読み直して確かめる（deleteOldCards）
 * - stale … 取ってあるが、文書の数か総回答がいまと違う（取り直しが要る）
 */
export function backupStatus(l: OldLight): 'none' | 'taken' | 'stale' {
  const m = l.meta;
  if (!m || m.deletedAt) return 'none';
  return m.cards.length === l.chunks && m.answers === l.answers ? 'taken' : 'stale';
}
