import { takeRemote, type Undone } from './cardCore';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）の記録を、端末とアカウントに置くところの共通の処理（2026-12-29。単語帳のバグの直し）。
 * 本人の約束：「いかなるデータも絶対消えない」。ここにあるものは、どれも記録を足す・新しいほうにするだけで、前の控えは消さない。
 *
 * 1. だれの控えか（deviceStore）
 *    端末の控えの名前（〇〇-cards-v1）には、だれの記録かが入っていなかった。同じ端末で別の人がログインすると、前の人の記録が混ざり、
 *    次の人のアカウントにも保存されていた。今ある控えは名前も中身もそのままで「その端末をいちばん使っている人」のものとし（〇〇-cards-owner に覚える）、
 *    ほかの人の分だけ 〇〇-cards-v1:{uid} に分ける。前の版に戻しても、今ある控えはそのまま読める。
 * 2. 2つのタブ（save・pull）
 *    端末の控えは丸ごと書き直すので、同じページを2つのタブで開くと、先に解いた分があとのタブの控えで消えていた。
 *    書く前に、ほかのタブが書いた分を取り込んでから書く。
 * 3. 電波（retry）
 *    開いたときの読み込みに失敗すると、そのページを閉じるまでアカウントに送られなかった。読めるまで送らず、読めるまでくり返し試す
 *    （電波が戻ったとき・画面に戻ったとき・だんだん間をあけて）。
 * 4. 写し（copyOnce）
 *    この版がはじめてアカウントに書く前に、そのときのアカウントの記録をそのまま別の文書（bk1229-srs-n）に写す。人とページごとに1回だけ。
 *
 * ここはテストでも読むので、読んだだけでは何もしない。
 */

export type Rec = { last?: number; [k: string]: unknown };
export type Recs = Record<string, Rec>;

/** 端末の保存（localStorage）。使えない端末でも、この回は動くようにする */
export type Ls = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>;
export const localStore = (): Ls | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const isObj = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
/** 端末の控えの中身（なければ {}、読めない・形が違うなら null） */
const parse = (raw: string | null): Record<string, unknown> | null => {
  try {
    const o: unknown = JSON.parse(raw || '{}');
    return isObj(o) ? o : null;
  } catch {
    return null;
  }
};

/** この端末でログインしたことのある人の uid（人ごとの鍵などの名前から）。学習の記録には触らない */
const UID_KEY = /^(?:anki-member|kk-gate|kobun330-key|ichimon-key|listen-key2?|rashinban-key|kakoset-key|anki-home-layout|anki-home-goals|kk|ks:inkbk|ks:inkw):([A-Za-z0-9]{20,})(?::|$)/;
export function uidsOn(ls: Ls): Set<string> {
  const out = new Set<string>();
  try {
    for (let i = 0; i < ls.length; i++) {
      const m = UID_KEY.exec(ls.key(i) || '');
      if (m) out.add(m[1]);
    }
  } catch {
    // 数えられなければ、ほかの人はいないとみなす（前と同じ動き）
  }
  return out;
}

/** 端末の記録とアカウントの記録に、同じもの（同じカードを同じ時刻に解いた記録）があるか */
export const overlaps = (a: Recs, b: Recs): boolean => Object.keys(a).some((k) => !!a[k]?.last && a[k].last === b[k]?.last);

/** 1つ戻るの覚えを合わせる（どのカードも、あとに取り消したほう） */
function mergeUndone(into: Undone, from: Undone): void {
  for (const k in from) if (from[k] > (into[k] || 0)) into[k] = from[k];
}

/**
 * ほかのタブが書いた控え（disk・diskUndone）を、この画面の記録に取り込む。変わったら true。
 * 新しいほうを残す。こちらにない記録は足す（自分が1つ戻るで取り消したものだけは足さない）。
 * ほかのタブで取り消したのと同じ記録がこちらにもあれば、こちらも取り消す前の記録に戻す（はじめてのカードなら記録を消す）
 */
export function mergeTab(srs: Recs, undone: Undone, disk: Recs, diskUndone: Undone): boolean {
  let changed = false;
  for (const k in diskUndone) {
    if (!(diskUndone[k] > (undone[k] || 0)) || srs[k]?.last !== diskUndone[k] || disk[k]?.last === diskUndone[k]) continue;
    if (disk[k]) srs[k] = disk[k];
    else delete srs[k];
    changed = true;
  }
  mergeUndone(undone, diskUndone);
  for (const k in disk) {
    if (!isObj(disk[k])) continue;
    if (srs[k] ? takeRemote(srs[k], disk[k], undone[k]) : disk[k].last === undefined || disk[k].last !== undone[k]) {
      srs[k] = disk[k];
      changed = true;
    }
  }
  return changed;
}

export interface DeviceStore {
  /** この端末の控えを読む（形がこわれていたら、別の名前に写してから空にする） */
  load: () => { srs: Recs; undone: Undone };
  /** 端末に書く（ほかのタブが書いた分を先に取り込む）。書けなければ false */
  save: (srs: Recs, undone: Undone) => boolean;
  /** 1つ戻るの覚えを書く（ほかのタブが書いた分は残す）。取り消したときは save より先に呼ぶ（ほかのタブは save の知らせで両方を読むため） */
  saveUndone: (undone: Undone) => void;
  /** ほかのタブが書いた分を取り込む。変わったら true */
  pull: (srs: Recs, undone: Undone) => boolean;
  /** 今使っている控えの名前の後ろ（はじめの人は ""、ほかの人は ":uid"） */
  slot: () => string;
  /** 今使っている控えの名前か（storage の知らせがこの控えのものか） */
  isMine: (key: string | null) => boolean;
  /**
   * アカウントを読んだあとに、端末の控えがその人のものかを決める（recs はアカウントの記録）。
   * 別の人の控えだったら、その人の控えに入れかえる（前の控えは端末に残す。この画面で解いた分は、前の控えから外して新しい控えに移す）。入れかえたら true
   */
  settle: (uid: string, recs: Recs, srs: Recs, undone: Undone) => boolean;
}

/**
 * ページの端末の控え。app は「wabun-cards」など、who は開いたときに分かっているログイン（勉強ホームが覚えた uid。分からなければ ""）。
 * at はページを開いた時刻（まだだれか分からないうちに解いた分を、その人の控えに移すため）
 */
export function deviceStore(app: string, who: string, ls: Ls | null, at: number): DeviceStore {
  const get = (k: string): string | null => {
    try {
      return ls ? ls.getItem(k) : null;
    } catch {
      return null;
    }
  };
  const put = (k: string, v: string): boolean => {
    try {
      if (!ls) return false;
      ls.setItem(k, v);
      return true;
    } catch {
      return false;
    }
  };
  // OWN … はじめの控えの持ち主。OWN:uid … その人の控えを別に作ったしるし（前の版の控えからの引き継ぎは1回だけ）
  const REC = app + '-v1', UND = app + '-undone', OWN = app + '-owner';
  const owner = (): { uid: string; at: number } | null => {
    const o = parse(get(OWN));
    return o && typeof o.uid === 'string' && o.uid ? { uid: o.uid, at: typeof o.at === 'number' ? o.at : 0 } : null;
  };
  const slotOf = (uid: string): string => {
    if (!uid) return '';
    const o = owner();
    if (o) return o.uid === uid ? '' : ':' + uid;
    return get(OWN + ':' + uid) !== null ? ':' + uid : '';
  };
  const read = (sl: string): { raw: string | null; srs: Recs; undone: Undone } => {
    const raw = get(REC + sl);
    let srs = parse(raw);
    if (!srs) {
      put(REC + sl + '-broken-' + at, raw as string);   // 読めない控えも消さずに残す
      srs = {};
    }
    return { raw, srs: srs as Recs, undone: (parse(get(UND + sl)) || {}) as Undone };
  };

  let sl = slotOf(who);
  let last: string | null = null, lastUndone: string | null = null;   // この画面が最後に読んだ・書いた控え（違っていたら、ほかのタブが書いた）
  let opened: string | null = null;   // 開いたときの控え
  /** ほかの人の控え from に入った、この画面で解いた分（mine）を、開いたときの記録に戻す（なかったカードなら外す）。ほかの記録には触らない */
  const giveBack = (from: string, mine: Recs): void => {
    const d = read(from).srs, was = (parse(opened) || {}) as Recs;
    const wrong = Object.keys(mine).filter((k) => d[k] && d[k].last === mine[k].last);
    if (!wrong.length) return;
    for (const k of wrong) {
      if (was[k]) d[k] = was[k];
      else delete d[k];
    }
    put(REC + from, JSON.stringify(d));
  };
  const pull = (srs: Recs, undone: Undone): boolean => {
    const raw = get(REC + sl);
    if (raw === last || raw === null) return false;
    const d = read(sl);
    last = raw;
    return mergeTab(srs, undone, d.srs, d.undone);
  };
  return {
    load: () => {
      const d = read(sl);
      last = opened = d.raw;
      lastUndone = get(UND + sl);
      return { srs: d.srs, undone: d.undone };
    },
    save: (srs, undone) => {
      pull(srs, undone);
      const raw = JSON.stringify(srs);
      if (!put(REC + sl, raw)) return false;
      last = raw;
      return true;
    },
    saveUndone: (undone) => {
      const now = get(UND + sl);
      if (now !== lastUndone) mergeUndone(undone, (parse(now) || {}) as Undone);
      lastUndone = JSON.stringify(undone);
      put(UND + sl, lastUndone);
    },
    pull,
    slot: () => sl,
    isMine: (key) => key === REC + sl,
    settle: (uid, recs, srs, undone) => {
      const plain = read('').srs;
      const o = owner();
      let next: string;
      if (o) next = o.uid === uid ? '' : ':' + uid;
      else if (get(OWN + ':' + uid) !== null) next = ':' + uid;
      else {
        // まだ決まっていない（この版ではじめて開いた）：控えが空・この端末を使ったのがこの人だけ・アカウントと同じ記録がある、ならこの人のもの
        const others = ls ? [...uidsOn(ls)].some((u) => u !== uid) : false;
        const mine = !Object.keys(plain).length || !others || overlaps(plain, recs);
        next = mine ? '' : ':' + uid;
        if (mine) put(OWN, JSON.stringify({ uid, at }));
      }
      const first = !!next && get(OWN + next) === null;
      if (next === sl && !first) return false;
      const d = read(next);
      const add: Recs = {};
      // 前の版で控えが混ざっていた人（端末の控えとアカウントに同じ記録がある）は、混ざっていたときまでの控えを1回だけ引き継ぐ（送っていない分を失わないため）
      if (first && o) {
        const old: Recs = {};
        for (const k in plain) if ((plain[k].last || 0) <= o.at) old[k] = plain[k];
        if (overlaps(old, recs)) Object.assign(add, old);
      }
      // だれか分からないうちに、この画面で解いた分
      const mine: Recs = {}, from = sl;
      if (next !== sl) for (const k in srs) if ((srs[k].last || 0) >= at) mine[k] = srs[k];
      Object.assign(add, mine);
      const keep = next === sl ? { ...srs } : {};
      for (const k in srs) delete srs[k];
      Object.assign(srs, d.srs);
      for (const src of [add, keep]) for (const k in src) if (!srs[k] || (src[k].last || 0) > (srs[k].last || 0)) srs[k] = src[k];
      const und = next === sl ? { ...undone, ...d.undone } : d.undone;
      for (const k in undone) delete undone[k];
      Object.assign(undone, und);
      sl = next;
      last = d.raw;
      const raw = JSON.stringify(srs);
      if (put(REC + sl, raw)) {
        last = raw;
        if (from !== sl) giveBack(from, mine);   // その人の控えに書けてから
      }
      lastUndone = JSON.stringify(undone);
      if (put(UND + sl, lastUndone) && last === raw && first) put(OWN + sl, JSON.stringify({ uid, at }));
      return true;
    },
  };
}

/* ---------- 読めるまで・送れるまでくり返す ---------- */

/** 次に試すまでの時間：10秒・20秒・40秒…5分まで */
export const waitOf = (n: number): number => Math.min(300_000, 10_000 * 2 ** Math.max(0, n - 1));

/** つながらないための失敗か（Firestore の例外の code）。ほかの失敗（1つの文書だけ書けないなど）は、次の文書へ進む */
export const offline = (e: unknown): boolean => ['unavailable', 'deadline-exceeded'].includes(String((e as { code?: unknown } | null)?.code));

export interface Retry {
  /** 今すぐ試す（動いている途中なら、終わってからの結果を待つ） */
  now: () => Promise<void>;
  /** うまくいったか */
  ok: () => boolean;
}

/**
 * fn がうまくいく（例外を投げない）まで試す。失敗したら間をあけてもう一度。電波が戻ったとき・画面に戻ったときはすぐ試す。
 * うまくいったら、もう試さない。失敗したら onFail
 */
export function retry(fn: () => Promise<void>, onFail: () => void): Retry {
  let done = false, busy: Promise<void> | null = null, n = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = (): Promise<void> => {
    if (done) return Promise.resolve();
    if (busy) return busy;
    clearTimeout(timer);
    busy = fn()
      .then(
        () => {
          done = true;
        },
        () => {
          n++;
          timer = setTimeout(() => void now(), waitOf(n));
          onFail();
        },
      )
      .finally(() => {
        busy = null;
      });
    return busy;
  };
  const again = () => {
    if (n) void now();   // うまくいったあと・動いている途中は、now が何もしない
  };
  window.addEventListener('online', again);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') again();
  });
  return { now, ok: () => done };
}

/* ---------- はじめて書く前の写し ---------- */

type Snap = { exists: boolean; data: () => unknown };
type DocRef = { get: () => Promise<Snap>; set: (d: Record<string, unknown>) => Promise<void> };

/** 写しの名前の頭（文書は bk1229-srs-0 など、しるしは bk1229） */
export const COPY = 'bk1229';

/**
 * アカウントの記録（snaps）を、そのまま別の文書に写す。人とページごとに1回だけで、しるしの文書があれば何もしない（前の写しを書きかえない）。
 * 写せなくても例外は投げず、ms より長くは待たない（次に開いたときにもう一度写す）。of は文書の名前から保存先を作る関数
 */
export function copyOnce(of: (name: string) => DocRef, snaps: readonly Snap[], flag: string, ls: Ls | null, ms = 15_000): Promise<void> {
  return Promise.race([copy(of, snaps, flag, ls), new Promise<void>((done) => setTimeout(done, ms))]);
}
async function copy(of: (name: string) => DocRef, snaps: readonly Snap[], flag: string, ls: Ls | null): Promise<void> {
  try {
    if (ls?.getItem(flag)) return;
  } catch {
    // 端末に覚えられなければ、毎回しるしの文書を見る
  }
  try {
    if (!(await of(COPY).get()).exists) {
      let n = 0;
      await Promise.all(
        snaps.map(async (s, i) => {
          const d = s.exists ? (s.data() as Record<string, unknown> | undefined) : undefined;
          if (!d) return;
          await of(COPY + '-srs-' + i).set(d);
          n++;
        }),
      );
      await of(COPY).set({ at: Date.now(), n });
    }
    ls?.setItem(flag, '1');
  } catch {
    // 次に開いたときにもう一度
  }
}
