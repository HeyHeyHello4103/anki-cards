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
 * - 文書ごとに at が新しいほうを残す。この端末の at は localStorage の listen-sync:{uid} に覚える。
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

/**
 * この端末（local。at は覚えた時刻、覚えていなければ 0）とアカウント（remote）を合わせる。
 * 文書ごとに at が新しいほうを残す。返すのは合わせた結果（merged）と、アカウントに送る文書の名前（push）。
 * この端末にだけあって at が 0 のもの（この端末で初めて合わせる前に付けた記録）は、送る（at は now にする）。
 */
export function merge(local: Docs, remote: Docs, now: number): { merged: Docs; push: string[] } {
  const merged: Docs = {};
  const push: string[] = [];
  for (const name of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[name];
    const r = remote[name];
    if (r && (!l || r.at >= l.at)) {
      merged[name] = r;
      continue;
    }
    if (!l) continue;
    const at = l.at || now;
    merged[name] = { v: l.v, at };
    if (!r || r.v !== l.v || r.at !== at) push.push(name);
  }
  return { merged, push };
}

/** 前に覚えた中身（before）と今の中身（after）を比べ、変わった文書の名前を返す（消えたものも入る） */
export function changed(before: Record<string, string>, after: Record<string, string>): string[] {
  const out: string[] = [];
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if ((before[name] ?? '') !== (after[name] ?? '')) out.push(name);
  }
  return out;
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
