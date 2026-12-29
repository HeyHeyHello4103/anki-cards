/**
 * 東大リスニング（listen/）の記録を、この端末（localStorage）とアカウント（Firestore）で合わせる決まり（docs/LISTEN.md）。
 * 読み書きそのものは src/listen/bridge.ts。ここは決め方だけ（テストできるように分けている）。
 *
 * - ページ（アーティファクト版と同じ本体）は記録を localStorage の3つのキーに置く。名前と形はアーティファクト版のまま。
 *     todai-listening-v1        聴いた・再生位置・速度・繰り返し・キムタツの解答など（S）
 *     todai-listening-marks-v1  東大のマークシートの答え（MS）
 *     todai-listening-qnote-v1  設問への書き込み（A。回ごとの線のリスト）
 * - アカウントでは users/{uid}/listen/{名前} に {v: 中身の文字列, at: 変えた時刻} で置く。
 *   名前は state・marks と、書き込みは回ごとに ink~<回>（1つの文書は1MBまでなので分ける）。
 * - 前にそろえた控えと比べて、回ごとに合わせる（merge3）。この端末の at は localStorage の listen-sync:{uid}、控えは listen-base:{uid}。
 * キーの名前と形（v・at、ink~）を変えると、保存した記録が読めなくなるので変えない。
 */

export const LS_KEYS = {
  state: 'todai-listening-v1',
  marks: 'todai-listening-marks-v1',
  ink: 'todai-listening-qnote-v1',
} as const;

export type Rec = { v: string; at: number };
export type Docs = Record<string, Rec>;

export const INK = 'ink~';
export const metaKey = (uid: string) => 'listen-sync:' + uid;

/** localStorage の中身（キー → 文字列）から、文書の名前 → 中身 を作る（at はまだ付けない） */
export function toDocs(ls: (key: string) => string | null): Record<string, string> {
  const out: Record<string, string> = {};
  const st = ls(LS_KEYS.state);
  if (st) out.state = st;
  const mk = ls(LS_KEYS.marks);
  if (mk) out.marks = mk;
  const ink = ls(LS_KEYS.ink);
  if (ink) {
    try {
      const a = JSON.parse(ink) as unknown;
      if (a && typeof a === 'object' && !Array.isArray(a)) {
        for (const [id, v] of Object.entries(a as Record<string, unknown>)) {
          if (Array.isArray(v) && v.length) out[INK + id] = JSON.stringify(v);
        }
      }
    } catch {
      // 壊れた書き込みはアカウントに送らない
    }
  }
  return out;
}

/** 文書の名前 → 中身 から、localStorage に書く3つの値を作る（ない・空なら null） */
export function fromDocs(docs: Record<string, string>): Record<keyof typeof LS_KEYS, string | null> {
  const ink: Record<string, unknown> = {};
  for (const [name, v] of Object.entries(docs)) {
    if (!name.startsWith(INK) || !v) continue;
    try {
      const a = JSON.parse(v) as unknown;
      if (Array.isArray(a) && a.length) ink[name.slice(INK.length)] = a;
    } catch {
      // 壊れた書き込みは捨てる
    }
  }
  return {
    state: docs.state || null,
    marks: docs.marks || null,
    ink: Object.keys(ink).length ? JSON.stringify(ink) : null,
  };
}

/* ---------- 合わせ方 ----------
 * 文書を丸ごと新しいほうに替えると、別の端末で増えた分が消える（2026-12-29 の点検の A1・A2）。
 * そこで、前にアカウントとそろえたときの中身（控え。localStorage の listen-base:{uid}）と比べて、
 * 「この端末で変えた所」と「ほかの端末で変わった所」を回ごとに合わせる。
 *   控えと比べて片方だけが変えた回 … 変えたほう（消したのも「変えた」に入る）
 *   両方が変えた回                 … あとで変えたほう。片方が消していたら、残っているほう
 *   控えがない（初めて合わせる）    … どちらかにある回は全部残す
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** 並びの違いを気にせずに比べるための文字列 */
function canon(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (isObj(v))
    return (
      '{' +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canon(v[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v) ?? 'null';
}

const parse = (v: string | undefined): unknown => {
  if (!v) return undefined;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return undefined;
  }
};

/** 2つの中身が同じか（キーの並びの違いは同じとみなす） */
export function sameDoc(a: string | undefined, b: string | undefined): boolean {
  if ((a || '') === (b || '')) return true;
  const x = parse(a);
  const y = parse(b);
  return x !== undefined && y !== undefined && canon(x) === canon(y);
}

/** 線1本の短い印（控えに線そのものを置くと、この端末の空きを倍使うため） */
function strokeId(s: unknown): string {
  const t = JSON.stringify(s);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** 控えに置く形。書き込みは線の印だけ（# で始める）、ほかはそのまま */
export function baseOf(name: string, v: string | undefined): string {
  if (!name.startsWith(INK)) return v || '';
  const a = parse(v);
  return '#' + (Array.isArray(a) ? a.map(strokeId).join(' ') : '');
}

export type How = {
  /** 両方が変えた所は、この端末のほうを残すか */
  mineNewer: boolean;
  /** この端末で初めて合わせる（速度・最後に開いた回などの設定は、アカウントのほうを使う） */
  first?: boolean;
};

const has = (o: Obj | undefined, k: string) => !!o && Object.prototype.hasOwnProperty.call(o, k);

/** 1つの表（回 → 中身）を合わせる。base がなければ、どちらかにある回を全部残す */
function mergeTable(base: Obj | undefined, mine: Obj, theirs: Obj, how: How, deep: boolean): Obj {
  const out: Obj = {};
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const m = mine[k];
    const t = theirs[k];
    const b = base?.[k];
    if (deep && (isObj(m) || isObj(t))) {
      // state の中の表（聴いた・位置・答え）は、もう1段下の回ごとに合わせる。表そのものがない側は「変えていない」とみなす
      out[k] = !isObj(m) ? t : !isObj(t) ? m : mergeTable(base ? (isObj(b) ? b : {}) : undefined, m, t, how, false);
      continue;
    }
    const eq = (x: Obj, y: Obj) => has(x, k) === has(y, k) && canon(x[k]) === canon(y[k]);
    let from: Obj;
    if (eq(mine, theirs)) from = mine;
    else if (base && eq(mine, base)) from = theirs;
    else if (base && eq(theirs, base)) from = mine;
    else if (!has(mine, k)) from = theirs;
    else if (!has(theirs, k)) from = mine;
    else from = deep && how.first ? theirs : how.mineNewer ? mine : theirs;
    if (has(from, k)) out[k] = from[k];
  }
  return out;
}

/** 書き込み（線のリスト）を合わせる。消した線は戻さず、どちらかで足した線は残す */
function mergeInk(base: string | undefined, mine: string, theirs: string, how: How): string {
  if (base === undefined) {
    // 控えがない：この端末に線がないだけでは、アカウントの線を消さない。アカウントで「全部消した」あとなら、それに合わせる
    if (!mine) return theirs;
    if (!theirs) return how.first || how.mineNewer ? mine : '';
  }
  const m = parse(mine);
  const t = parse(theirs);
  const M = Array.isArray(m) ? m.map((s: unknown) => [strokeId(s), s] as const) : [];
  const T = Array.isArray(t) ? t.map((s: unknown) => [strokeId(s), s] as const) : [];
  const b = new Set((base ?? '#').slice(1).split(' ').filter(Boolean));
  const inM = new Set(M.map((x) => x[0]));
  const inT = new Set(T.map((x) => x[0]));
  const out = T.filter(([id]) => inM.has(id) || !b.has(id)).concat(M.filter(([id]) => !inT.has(id) && !b.has(id)));
  return out.length ? JSON.stringify(out.map((x) => x[1])) : '';
}

/** state にある回の数（聴いた・位置・答えの合計） */
const rows = (o: Obj) => Object.values(o).reduce<number>((n, v) => n + (isObj(v) ? Object.keys(v).length : 0), 0);

/**
 * 1つの文書を合わせる。
 * base … 前にそろえたときの控え（baseOf の形）。なければ undefined
 * mine … この端末の中身。undefined は「この端末では触っていない」、'' は「全部消した」（書き込みだけ）
 * theirs … アカウントの中身。undefined は「アカウントにまだない」
 */
export function merge3(name: string, base: string | undefined, mine: string | undefined, theirs: string | undefined, how: How): string {
  if (mine === undefined) return theirs ?? '';
  if (theirs === undefined || sameDoc(mine, theirs)) return mine;
  if (name.startsWith(INK)) return mergeInk(base, mine, theirs, how);
  const m = parse(mine);
  const t = parse(theirs);
  if (!isObj(m)) return isObj(t) ? theirs : mine;
  if (!isObj(t)) return mine;
  const b = parse(base);
  // 位置を消す操作はないので、使っていた state が空になるのは、前の版の画面が空で上書きしたときだけ。「全部消した」とみなさない
  const wiped = name === 'state' && !rows(t) && isObj(b) && rows(b) >= 3;
  const out = mergeTable(isObj(b) && !wiped ? b : undefined, m, t, how, name === 'state');
  const c = canon(out);
  return c === canon(t) ? theirs : c === canon(m) ? mine : JSON.stringify(out);
}

/** 前にアカウントとそろえたときの控え。old は、控えを置き始める前の版から使っている端末か */
export type Base = { old: boolean; v: Record<string, string> };

/** 1つの文書の合わせ方（あとで変えたのはどちらか・初めてか）を決めて合わせる */
export function mergeRec(name: string, base: Base, mine: Partial<Rec> | undefined, theirs: Rec | undefined): string {
  return merge3(name, base.v[name], mine?.v, theirs?.v, {
    mineNewer: (mine?.at ?? 0) > (theirs?.at ?? 0),
    first: !base.old && base.v[name] === undefined,
  });
}

/**
 * この端末（local。at は覚えた時刻、覚えていなければ 0）とアカウント（remote）を合わせる。
 * 返すのは合わせた結果（merged）と、アカウントに送る文書の名前（push）。
 */
export function merge(base: Base, local: Docs, remote: Docs, now: number): { merged: Docs; push: string[] } {
  const merged: Docs = {};
  const push: string[] = [];
  for (const name of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[name];
    const r = remote[name];
    const v = mergeRec(name, base, l, r);
    if (r && sameDoc(v, r.v)) {
      merged[name] = r;
      continue;
    }
    if (!r && !v) continue; // 端末にもアカウントにもない書き込み
    merged[name] = { v, at: r ? Math.max(now, r.at + 1) : l?.at || now };
    push.push(name);
  }
  return { merged, push };
}

/* ---------- だれの記録か ----------
 * 記録の3つのキーは人ごとに分かれていない（アーティファクト版のまま）。同じ端末で別の人がログインすると、
 * 前の人の記録が次の人のアカウントに入っていた（2026-12-29 の点検の A6）。
 * だれの記録かを listen-owner に覚え、違う人が開いたら、前の人の分を listen-keep:{uid} にしまって（消さない）入れ替える。
 */

export const OWNER_KEY = 'listen-owner';
export const keepKey = (uid: string) => 'listen-keep:' + uid;
export const baseKey = (uid: string) => 'listen-base:' + uid;

/** 持ち主を覚えていない端末（前の版）で、最後に記録を変えた人。metas は uid → 覚えた時刻 */
export function lastUser(metas: Record<string, Record<string, number>>, me: string): string | null {
  let who: string | null = null;
  let best = -1;
  for (const [uid, at] of Object.entries(metas)) {
    const t = Math.max(0, ...Object.values(at).filter((x) => typeof x === 'number'));
    if (t > best || (t === best && uid === me)) {
      best = t;
      who = uid;
    }
  }
  return who;
}

/** localStorage のキーが、記録の3つのキーのどれか */
export function isRecordKey(key: string): boolean {
  return key === LS_KEYS.state || key === LS_KEYS.marks || key === LS_KEYS.ink;
}

/** 音声の置き場（共通テスト過去問演習の音声と同じリポジトリ kyotsu-kakomon-data。サイトは同じオリジン heyheyhello4103.github.io の下） */
export const AUDIO_BASE = '/kyotsu-kakomon-data/enc/listen/audio/';

/** キムタツ2冊（kb・ks）の音声の置き場（このサイトの listen/admin/。ページからの相対）。
 *  管理者だけが読める鍵（adminkeys/listen）で暗号化してある（2026-12-11。docs/LISTEN.md） */
export const ADMIN_AUDIO_BASE = 'admin/';

/** キムタツ2冊の音声か（管理者だけが聞ける） */
export function isAdminAudio(rel: string): boolean {
  return /^(?:audio\/)?k[bs]\//.test(rel);
}

/** rel はページの url() の値（audio/2001-3A.mp3・audio/kb/1-A.mp3）。置き場では audio/ を除いた名前に .bin を付ける。
 *  東大はみんなの鍵の置き場（AUDIO_BASE）、キムタツ2冊は管理者の鍵の置き場（ADMIN_AUDIO_BASE） */
export function audioPath(rel: string): string {
  const name = rel.replace(/^audio\//, '');
  if (!/^(?:\d{4}-3[ABC]|kb\/(?:\d{1,2}-[ABC]|Ex-\d)|ks\/\d{1,2}-[ABC])\.mp3$/.test(name)) throw new Error('音声の名前が違います: ' + rel);
  return (isAdminAudio(name) ? ADMIN_AUDIO_BASE : AUDIO_BASE) + name + '.bin';
}
