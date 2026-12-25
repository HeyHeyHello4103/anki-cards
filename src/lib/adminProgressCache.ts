import type { MemberDoc } from './types';

/**
 * 管理 → 学習状況 の一覧の控え（このタブの sessionStorage。2026-12-25）。
 * 見るだけモードの「やめる」はページを開き直して学習状況に戻るので、前回の一覧をすぐ出し、裏で読み直す（src/pages/Admin.tsx の Progress）。
 * - タブを閉じれば消える。ほかのタブには効かない。
 * - 書いた管理者（by）と違う人がログインしているときは使わない。
 * - 書くのは、読み直しが全員分そろったときだけ（途中の一覧は残さない）。
 * - 中身は管理者がこのタブで見た一覧と同じ（名前・メール・時刻）。見るだけモードの画面には管理の入口がないので、そこからは読み書きしない。
 */
export const PROGRESS_CACHE_KEY = 'anki-admin-progress';

/** 一覧の1人分（ホームを開いた時刻は別に homeAt で持つ） */
export type ProgressBase = { uid: string; email: string; label: string; kyotsuAt: number };

export type ProgressCache = {
  by: string;
  at: number;
  base: ProgressBase[];
  homeAt: Record<string, number>;
  members: Record<string, MemberDoc>;
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 保存した中身を確かめて返す。形が違う・別の管理者のものなら null */
export function parseProgressCache(raw: string | null, by: string): ProgressCache | null {
  try {
    const v = JSON.parse(raw || 'null') as unknown;
    if (!isObj(v) || v.by !== by || !by || typeof v.at !== 'number' || !Array.isArray(v.base) || !isObj(v.homeAt) || !isObj(v.members)) return null;
    const base: ProgressBase[] = [];
    for (const b of v.base) {
      if (!isObj(b) || typeof b.uid !== 'string' || !b.uid || typeof b.email !== 'string' || typeof b.label !== 'string') return null;
      base.push({ uid: b.uid, email: b.email, label: b.label, kyotsuAt: typeof b.kyotsuAt === 'number' ? b.kyotsuAt : 0 });
    }
    const homeAt: Record<string, number> = {};
    for (const b of base) {
      const at = v.homeAt[b.uid];
      // 全員分そろったときだけ書くので、欠けていたら控えごと使わない
      if (typeof at !== 'number') return null;
      homeAt[b.uid] = at;
    }
    const members: Record<string, MemberDoc> = {};
    for (const [email, m] of Object.entries(v.members)) {
      if (isObj(m) && (m.role === 'admin' || m.role === 'member')) members[email] = m as unknown as MemberDoc;
    }
    return { by, at: v.at, base, homeAt, members };
  } catch {
    return null;
  }
}

export function readProgressCache(by: string): ProgressCache | null {
  try {
    return parseProgressCache(sessionStorage.getItem(PROGRESS_CACHE_KEY), by);
  } catch {
    return null;
  }
}

export function writeProgressCache(c: ProgressCache): void {
  try {
    sessionStorage.setItem(PROGRESS_CACHE_KEY, JSON.stringify(c));
  } catch {
    // 保存できなくても、毎回読むだけ
  }
}
