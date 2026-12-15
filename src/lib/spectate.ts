/**
 * 見るだけモード：管理者が、利用者の画面をその人と同じように開いて見る（本人の希望・2026-12-14
 * 「普通に本人みたいな感じで、マイクラのスペクテイターモードみたいな感じで」「みている時でも利用者の操作には一切影響及ぼさないように」）。
 *
 * 始め方：管理 → 学習状況 の「画面を見る」。このタブの sessionStorage の anki-spectate に { uid, name, email, by, at } を置いて開き直す。
 *   uid・name・email … 見る人。by … 始めた管理者の uid。at … 始めた時刻。
 *   ログインしている人が by と違えば（ログアウトした・別の人に替わった）すぐやめる。3時間たつと、次に開いたときにやめる。
 *   sessionStorage なのでタブを閉じれば消え、ほかのタブ（ふだんの画面）には効かない。
 *
 * 見るだけモードのあいだは：
 *   1. 読む先を見る人にする（App.tsx・各カードのページの bridge・共通テスト過去問演習の main.js が viewUid を使う）。
 *   2. Firestore への書き込みをすべて止める。firebase/firestore を src/lib/firestoreGuard.ts に差し替えて（vite.config.ts の alias）、
 *      setDoc・updateDoc・deleteDoc・addDoc・writeBatch・runTransaction の書き込みを何もしないで終わらせる。
 *      ルールでも、管理者はほかの人の users/{uid}/** に書けない（firestore.rules）。
 *   3. この端末の保存（localStorage）を、このページの中だけの入れ物に差し替える（memoryStorage）。
 *      見る人の記録を管理者の端末の記録に混ぜず、管理者の記録を見る人の画面に混ぜない。閉じれば消える。
 *      ログインと問題・カードの鍵のキー（passThrough）だけは本物を読み書きする（管理者自身のもので、記録ではない）。
 *   4. 画面の上に「〇〇さんの画面を見ています（保存されません）　やめる」の帯を出す（showSpectateBar）。
 *
 * 共通テスト過去問演習（kyotsu-kakomon の src/spectate.js）も同じキー・同じ形を読む。変えるときは両方を変える。
 */

export const SPECTATE_KEY = 'anki-spectate';
export const SPECTATE_MAX_MS = 3 * 60 * 60 * 1000;

export type Spectate = { uid: string; name: string; email: string; by: string; at: number };

/** 保存した中身を確かめて返す。形が違う・古すぎるときは null */
export function parseSpectate(raw: string | null, now: number): Spectate | null {
  try {
    const v = JSON.parse(raw || 'null') as Partial<Spectate> | null;
    if (!v || typeof v.uid !== 'string' || !v.uid || typeof v.by !== 'string' || !v.by || typeof v.at !== 'number') return null;
    if (v.uid === v.by || !(now - v.at >= 0 && now - v.at < SPECTATE_MAX_MS)) return null;
    return {
      uid: v.uid,
      name: typeof v.name === 'string' && v.name ? v.name : '利用者',
      email: typeof v.email === 'string' ? v.email : '',
      by: v.by,
      at: v.at,
    };
  } catch {
    return null;
  }
}

function readSpectate(): Spectate | null {
  try {
    const raw = sessionStorage.getItem(SPECTATE_KEY);
    if (raw === null) return null;
    const s = parseSpectate(raw, Date.now());
    if (!s) sessionStorage.removeItem(SPECTATE_KEY);
    return s;
  } catch {
    return null;
  }
}

/** このページを開いたときの見るだけモード（開いているあいだは変わらない。変えるときは開き直す） */
export const SPECTATE: Spectate | null = typeof window === 'undefined' ? null : readSpectate();

export const spectating = (): boolean => SPECTATE !== null;

/** 見るだけモードをやめる（開き直すまで今のページは見るだけのまま） */
export function stopSpectate() {
  try {
    sessionStorage.removeItem(SPECTATE_KEY);
  } catch {
    // 消せなくても3時間で切れる
  }
}

/** 同じページの中の # の行き先なら書き換えて開き直し、別のページならそこへ移る（どちらもページを読み込み直す） */
function reloadAt(href: string) {
  const u = new URL(href, location.href);
  if (u.origin === location.origin && u.pathname === location.pathname && u.search === location.search) {
    history.replaceState(null, '', u.hash || '#/');
    location.reload();
  } else location.assign(u.href);
}

/** 見るだけモードを始めて、勉強ホームのトップをその人として開き直す（管理 → 学習状況 の「画面を見る」） */
export function startSpectate(target: { uid: string; name: string; email: string }, by: string, href = '#/') {
  const v: Spectate = { uid: target.uid, name: target.name, email: target.email, by, at: Date.now() };
  sessionStorage.setItem(SPECTATE_KEY, JSON.stringify(v));
  reloadAt(href);
}

/**
 * 記録を読む人の uid。ふだんはログインしている人。見るだけモードなら見る人。
 * 見るだけモードを始めた管理者と違う人がログインしていたら、見るだけモードをやめて開き直す（例外を投げて、続きを止める）
 */
export function viewUid(loginUid: string): string {
  if (!SPECTATE) return loginUid;
  if (loginUid !== SPECTATE.by) {
    stopSpectate();
    location.reload();
    throw new Error('見るだけモードをやめました');
  }
  return SPECTATE.uid;
}

/* ---------- この端末の保存の差し替え ---------- */

const PASS_EXACT = new Set(['anki-home', 'kk-login', 'kk:theme', 'wabun-cards-key', 'chiri-cards-key']);
const PASS_PREFIX = ['firebase:', 'firestore_', 'anki-member:', 'kk-gate:', 'kobun330-key:', 'ichimon-key:', 'listen-key:', 'listen-key2:', 'rashinban-key:'];

/**
 * 見るだけモードでも本物の localStorage を読み書きするキー。ログイン（Firebase・勉強ホームのログイン・利用登録の控え）、
 * Firestore がタブどうしで読み込みを分け合うための印（firestore_…。ほかのタブとそろわないと読み込みが止まる）、
 * 表示の明るさ、問題・カードの鍵だけ。どれも管理者自身のもので、学習の記録ではない
 */
export const passThrough = (k: string): boolean => PASS_EXACT.has(k) || PASS_PREFIX.some((p) => k.startsWith(p));

/** localStorage の代わり。passThrough のキーは本物へ、ほかはこのページの中だけに置く（はじめは空） */
export function memoryStorage(real: Storage | null): Storage {
  const mem = new Map<string, string>();
  const api = {
    getItem(k: string): string | null {
      k = String(k);
      if (passThrough(k)) return real ? real.getItem(k) : null;
      return mem.has(k) ? (mem.get(k) as string) : null;
    },
    setItem(k: string, v: string): void {
      k = String(k);
      if (passThrough(k)) real?.setItem(k, String(v));
      else mem.set(k, String(v));
    },
    removeItem(k: string): void {
      k = String(k);
      if (passThrough(k)) real?.removeItem(k);
      else mem.delete(k);
    },
    clear(): void {
      mem.clear();
    },
    key(i: number): string | null {
      return [...mem.keys()][i] ?? null;
    },
    get length(): number {
      return mem.size;
    },
  };
  // localStorage.foo・Object.keys(localStorage) の使い方にも合わせる（中身は mem のキーだけ）
  return new Proxy(api, {
    get(t, p) {
      if (typeof p !== 'string' || p in t) return Reflect.get(t, p);
      return mem.get(p);
    },
    set(t, p, v) {
      if (typeof p !== 'string' || p in t) return false;
      api.setItem(p, v);
      return true;
    },
    has(t, p) {
      return p in t || (typeof p === 'string' && mem.has(p));
    },
    deleteProperty(t, p) {
      if (typeof p === 'string' && !(p in t)) mem.delete(p);
      return true;
    },
    ownKeys() {
      return [...mem.keys()];
    },
    getOwnPropertyDescriptor(t, p) {
      if (typeof p === 'string' && !(p in t) && mem.has(p)) return { value: mem.get(p), writable: true, enumerable: true, configurable: true };
      return undefined;
    },
  }) as unknown as Storage;
}

function installStorage() {
  let real: Storage | null = null;
  try {
    real = window.localStorage;
  } catch {
    real = null;
  }
  const fake = memoryStorage(real);
  Object.defineProperty(window, 'localStorage', { configurable: true, enumerable: true, get: () => fake });
  if (window.localStorage !== fake) throw new Error('localStorage を差し替えられませんでした');
}

// 読み込んだ時点で差し替える（各ページの入口で、ほかより先に読み込む）。差し替えられなければ見るだけモードをやめて開き直す
if (SPECTATE) {
  try {
    installStorage();
  } catch {
    stopSpectate();
    location.reload();
  }
}

/* ---------- 帯 ---------- */

/**
 * 画面の上の帯「〇〇さんの画面を見ています（保存されません）　やめる」。どのページでも同じ見た目（React を使わない）。
 * exitHref：「やめる」で戻る所（勉強ホームの 管理 → 学習状況）
 */
export function showSpectateBar(exitHref: string) {
  const s = SPECTATE;
  if (!s || typeof document === 'undefined') return;
  const add = () => {
    if (document.getElementById('spectate-bar')) return;
    document.documentElement.dataset.spectate = '1';
    const bar = document.createElement('div');
    bar.id = 'spectate-bar';
    bar.setAttribute('role', 'status');
    bar.style.cssText = [
      'position:fixed',
      'z-index:2147483000',
      'top:calc(env(safe-area-inset-top) + 2px)',
      'left:50%',
      'transform:translateX(-50%)',
      'max-width:calc(100vw - 16px)',
      'box-sizing:border-box',
      'display:flex',
      'align-items:center',
      'gap:8px',
      'height:26px',
      'padding:0 4px 0 12px',
      'border-radius:999px',
      'background:#A8620A',
      'color:#fff',
      "font:600 12px/1 'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP','Yu Gothic UI','Yu Gothic',Meiryo,system-ui,sans-serif",
      'box-shadow:0 2px 8px rgba(0,0,0,.18)',
      'white-space:nowrap',
    ].join(';');
    const text = document.createElement('span');
    text.style.cssText = 'overflow:hidden;text-overflow:ellipsis;min-width:0';
    text.textContent = `${s.name}さんの画面を見ています（保存されません）`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'やめる';
    btn.style.cssText =
      'flex:none;height:20px;padding:0 10px;border:1px solid rgba(255,255,255,.85);border-radius:999px;background:transparent;color:#fff;font:inherit;cursor:pointer';
    btn.addEventListener('click', () => {
      stopSpectate();
      reloadAt(exitHref);
    });
    bar.append(text, btn);
    // 帯の下にページの頭が隠れないよう、ページのいちばん上に帯の高さだけ空ける
    const space = document.createElement('div');
    space.id = 'spectate-space';
    space.style.cssText = 'height:30px';
    document.body.prepend(space);
    document.body.append(bar);
  };
  if (document.body) add();
  else document.addEventListener('DOMContentLoaded', add, { once: true });
}
