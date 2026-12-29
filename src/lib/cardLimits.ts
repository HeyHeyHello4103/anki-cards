/**
 * 暗記カードの「上限設定」（英語・古文漢文・地理・一問一答のページと、まちがいカード。docs/DESIGN.md「1日の上限」）。
 * 本人の希望（2026-12-21）：「区分ごとに枚数設定して保存できるような仕組み」「上限設定で一個ボタン作っといてそれ押したら開ける」
 * 「今日/のやつはひとつひとつはいらん、総和が普通の画面の方で見れたらいい」「新規は全体で設定」「復習の全体のはいらん」
 * 「数字の入力のやつを右に詰めといて」。
 *
 * - ふつうの画面は「上限設定」ボタンと、その横の「今日 新規 n / 上限・復習 n / 上限」（合計だけ）。
 * - 押すと窓が開き、表で決める（やめる｜保存）。
 *   新規/日：デッキ全体で1つ（初期 10。本の順に出す。区分で絞ればその区分から）。
 *   復習/日：区分ごと（区分のないデッキは1つ）。空欄＝上限なし（初期はすべて空欄）。
 *   ふつうの画面の復習の上限は、区分の数を足したもの（1つでも空欄なら上限なし）。
 * - 数えるのはデッキ全体の今日の枚数（区分・定着度で絞って解いても合わせて数える）。
 *   復習は「今日より前に解き始めたカードを今日解いた枚数」、新規は「今日はじめて解いた枚数」。
 * - 区分の上限に届いたら、その区分の残りの復習は翌日以降に回す（記録は変えない）。選ぶ順は
 *   間違えたことのあるカード → 期限の古い順。今日いちど見て「できなかった」カードのやり直しは、上限に届いても出し切る。
 * - 保存はアカウント（ページの保存先の limits。まちがいカードは users/{uid}/mcard/main の lim）。どの端末でも同じ。
 *   ログインしていなければこの端末だけ。前の「新規/日」「復習/日」の欄（この端末だけ）に入れた数字は、
 *   アカウントにまだそのデッキの設定がなければ引き継ぐ（ページの legacy。保存を押すとアカウントに入る）。
 *
 * ページの本体（<script id="app">）はふつうの script なので、window.CardLimits から使う（src/lib/cardLimitsPage.ts。
 * ページの index.html で bridge.ts より前に読む）。見た目は src/lib/cardLimits.css。
 * ここはテストでも読むので、読んだだけでは画面に触らない（窓は openLimits を呼んだときに作る）。
 */

/** 空欄（上限なし）を数で覚えるときの値（前の欄と同じ） */
export const NOLIM = 9999;
/** 新規/日の初期の値 */
export const NEW_DEFAULT = 10;
/** 区分のないデッキ（区分が1つのデッキ・まちがいカード）の復習/日を入れる名前（Firestore の名前は空にできないため ""ではなく） */
export const ALL = '*';

/** 1つのデッキの設定。n＝新規/日（ないときは初期の値、NOLIM＝上限なし）、r＝区分ごとの復習/日（ない区分は上限なし。区分のないデッキは ALL） */
export interface LimDeck {
  n?: number;
  r?: Record<string, number>;
}
export interface LimDoc {
  decks: Record<string, LimDeck>;
}

/** 記録のうち、ここで使うところ（ページの記録とまちがいカードの記録のどちらも、呼ぶ側でこの形にして渡す） */
export interface Rec {
  /** 最後に解いた時刻 */
  last?: number;
  /** はじめて解いた時刻 */
  first?: number;
  /** 覚えたあとで忘れた回数 */
  lapses?: number;
  /** はじめての評価（英語のページだけ。0・1＝できなかった・あやしい） */
  fg?: number;
}

/** 上限として使える数か（0 以上の整数で、上限なしの値より小さい） */
export const isLim = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < NOLIM;

/** 入れた文字から数を読む（全角の数字も読む。最初の数字のまとまりだけ使う）。数字がなければ null（空欄＝上限なし） */
export function readNum(s: string): number | null {
  const m = s.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)).match(/\d+/);
  return m ? Math.min(NOLIM, parseInt(m[0], 10)) : null;
}

/** 新規/日（上限なしは NOLIM） */
export const newOf = (d: LimDeck | undefined): number => (d && Number.isInteger(d.n) && (d.n as number) >= 0 ? Math.min(NOLIM, d.n as number) : NEW_DEFAULT);

/** ふつうの画面に出す復習の上限：区分の数の合計（1つでも空欄なら NOLIM） */
export function revTotal(d: LimDeck | undefined, secs: string[]): number {
  const keys = secs.length > 1 ? secs : [ALL];
  let sum = 0;
  for (const k of keys) {
    const v = d?.r?.[k];
    if (!isLim(v)) return NOLIM;
    sum += v;
  }
  return Math.min(NOLIM, sum);
}

/**
 * 前の欄（この端末だけ）の値を、この形にする。n＝新規/日、r＝デッキ全体の復習/日、out＝「上限」の行で外した区分、secs＝上限の区分。
 * 復習/日は、外していない区分に同じくらいずつ分ける（200・5区分なら40ずつ。前の鉄壁の等分と同じ。割り切れない分は前の区分から1ずつ）。
 * 外した区分は空欄（上限なし）。何も入れていなければ null
 */
export function fromOld(o: { n?: unknown; r?: unknown; out?: unknown; secs: string[] }): LimDeck | null {
  const d: LimDeck = {};
  if (Number.isInteger(o.n) && (o.n as number) >= 0) d.n = Math.min(NOLIM, o.n as number);
  if (isLim(o.r)) {
    const out = new Set(Array.isArray(o.out) ? (o.out as unknown[]).map(String) : []);
    const keys = o.secs.length > 1 ? o.secs.filter((s) => !out.has(s)) : [ALL];
    if (keys.length) {
      const base = Math.floor(o.r / keys.length);
      const extra = o.r % keys.length;
      d.r = {};
      keys.forEach((k, i) => ((d.r as Record<string, number>)[k] = base + (i < extra ? 1 : 0)));
    }
  }
  return Object.keys(d).length ? d : null;
}

export interface PickOpts<C> {
  /** 期限が来た復習（今の絞り込みの中） */
  due: C[];
  /** デッキ全体（今日すでに復習した枚数を区分ごとに数える） */
  all: C[];
  rec: (c: C) => Rec | undefined;
  /** 期限の時刻 */
  dueAt: (c: C) => number;
  /** 上限の区分（区分のないデッキは ALL） */
  sec: (c: C) => string;
  /** 区分ごとの復習/日 */
  r: Record<string, number> | undefined;
  /** 今日の0時 */
  today: number;
}

/** 復習のうち今日出すもの（keep）と、上限で翌日以降に回した枚数（held）。並べ方は呼ぶ側のまま */
export function pickReviews<C>(o: PickOpts<C>): { keep: Set<C>; held: number } {
  const { today } = o;
  const doneIn = new Map<string, number>();
  for (const c of o.all) {
    const st = o.rec(c);
    if (st && (st.last || 0) >= today && (st.first || 0) < today) doneIn.set(o.sec(c), (doneIn.get(o.sec(c)) || 0) + 1);
  }
  const seen = (c: C) => (o.rec(c)?.last || 0) >= today;
  const weak = (c: C) => {
    const st = o.rec(c);
    return st && ((st.lapses || 0) > 0 || st.fg === 0 || st.fg === 1) ? 0 : 1;
  };
  const groups = new Map<string, C[]>();
  for (const c of o.due) {
    const k = o.sec(c);
    const g = groups.get(k);
    if (g) g.push(c);
    else groups.set(k, [c]);
  }
  const keep = new Set<C>();
  let held = 0;
  groups.forEach((g, k) => {
    const lim = o.r?.[k];
    if (!isLim(lim)) {
      g.forEach((c) => keep.add(c));
      return;
    }
    g.filter(seen).forEach((c) => keep.add(c));
    const rest = g.filter((c) => !seen(c)).sort((a, b) => weak(a) - weak(b) || o.dueAt(a) - o.dueAt(b));
    const room = Math.max(0, lim - (doneIn.get(k) || 0));
    rest.slice(0, room).forEach((c) => keep.add(c));
    held += Math.max(0, rest.length - room);
  });
  return { keep, held };
}

/** ふつうの画面の「上限設定」の横：今日 新規 n / 上限・復習 n / 上限（上限なしは「/ 上限」を出さない） */
export function nowHtml(o: { newDone: number; newLim: number; revDone: number; revLim: number }): string {
  const part = (lb: string, n: number, lim: number) => lb + ' <b>' + n + '</b>' + (lim < NOLIM ? ' / ' + lim : '');
  return '今日 ' + part('新規', o.newDone, o.newLim) + '・' + part('復習', o.revDone, o.revLim);
}

/* ---------- 保存 ---------- */

interface DocRef {
  get: () => Promise<{ exists: boolean; data: () => unknown } | { exists: () => boolean; data: () => unknown }>;
  set: (data: LimDoc & { at: number }) => Promise<void>;
}

/** 1つのデッキの設定を読む（変な値は捨てる）。形が違えば null */
export function readDeck(v: unknown): LimDeck | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { n?: unknown; r?: unknown };
  const d: LimDeck = {};
  if (Number.isInteger(o.n) && (o.n as number) >= 0) d.n = Math.min(NOLIM, o.n as number);
  if (o.r && typeof o.r === 'object') {
    const r: Record<string, number> = {};
    for (const [s, n] of Object.entries(o.r as Record<string, unknown>)) if (isLim(n)) r[s] = n;
    d.r = r;
  }
  return d;
}

/** 保存の形を読む（変な値は捨てる） */
export function readDoc(x: unknown): LimDoc {
  const out: LimDoc = { decks: {} };
  const ds = x && typeof x === 'object' ? (x as { decks?: unknown }).decks : null;
  if (!ds || typeof ds !== 'object') return out;
  for (const [k, v] of Object.entries(ds as Record<string, unknown>)) {
    const d = readDeck(v);
    if (d) out.decks[k] = d;
  }
  return out;
}

const exists = (s: { exists: boolean | (() => boolean) }) => (typeof s.exists === 'function' ? s.exists() : s.exists);

export interface LimStore {
  /** デッキの設定。アカウント（なければこの端末）にまだなければ legacy（前の欄の値）を使う */
  get: (key: string, legacy?: () => LimDeck | null) => LimDeck;
  /** 保存する（この端末と、ログインしていればアカウント） */
  set: (key: string, v: LimDeck) => Promise<void>;
  /** アカウントの保存先をつなぐ。読み込んで変わったら onChange（画面に戻ってきたときも読み直す） */
  attach: (ref: DocRef, onChange: () => void) => Promise<void>;
  /** アカウントにつながっているか */
  account: () => boolean;
  /** 端末の控えの名前を変えて読み直す（同じ端末でほかの人がログインしていたと分かったとき。src/lib/cardAccount.ts の settle） */
  use: (lsKey: string) => void;
}

/**
 * ページごとの保存（lsKey はこの端末の控えの名前）。
 * アカウントにまだ送れていないデッキは控えの wait に覚え、つながったら送る。それまではアカウントの前の数字に戻さない
 * （前は電波なしで変えた上限が、つながったときに前の数字に戻っていた。2026-12-29）。
 */
export function makeStore(lsKey: string): LimStore {
  let name = lsKey;
  let doc: LimDoc = { decks: {} };
  let wait = new Set<string>();
  const lsRead = () => {
    let o: unknown = null;
    try {
      o = JSON.parse(localStorage.getItem(name) || '{}');
    } catch {
      // 読めなければ空から
    }
    doc = readDoc(o);
    const w = o && typeof o === 'object' ? (o as { wait?: unknown }).wait : null;
    wait = new Set(Array.isArray(w) ? w.filter((k): k is string => typeof k === 'string' && k in doc.decks) : []);
  };
  const lsWrite = () => {
    try {
      localStorage.setItem(name, JSON.stringify(wait.size ? { ...doc, wait: [...wait] } : doc));
    } catch {
      // 保存できなくても、この回は使える
    }
  };
  lsRead();
  let ref: DocRef | null = null;
  /** アカウントから読む（まだ送れていないデッキは、この端末の数字のまま）。変わったら true */
  const pull = async (): Promise<boolean> => {
    if (!ref) return false;
    const s = await ref.get();
    if (!exists(s)) return false;
    const next: LimDoc = { decks: { ...doc.decks, ...readDoc(s.data()).decks } };
    wait.forEach((k) => (next.decks[k] = doc.decks[k]));
    const changed = JSON.stringify(next) !== JSON.stringify(doc);
    doc = next;
    lsWrite();
    return changed;
  };
  /** アカウントに書く。書けたら、書いた数字のままのデッキを wait から外す */
  const send = async () => {
    if (!ref) return;
    const sent = doc.decks;
    await ref.set({ decks: sent, at: Date.now() });
    wait.forEach((k) => doc.decks[k] === sent[k] && wait.delete(k));
    lsWrite();
  };
  const sync = async (onChange: () => void) => {
    try {
      const changed = await pull();
      if (changed) onChange();
      if (wait.size) await send();
    } catch {
      // 読めなければこの端末の控えのまま。次に画面に戻ってきたときにもう一度
    }
  };
  return {
    get: (key, legacy) => doc.decks[key] ?? legacy?.() ?? {},
    set: async (key, v) => {
      doc = { decks: { ...doc.decks, [key]: v } };
      wait.add(key);
      lsWrite();
      if (!ref) return;
      try {
        await pull(); // 別の端末で変えたほかのデッキを消さないように、読んでから書く
      } catch {
        return; // 読めないうちは書かない。つながったとき（sync）に送る
      }
      await send();
    },
    attach: async (r, onChange) => {
      const again = !!ref;
      ref = r;
      await sync(onChange);
      if (again) return;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void sync(onChange);
      });
      window.addEventListener('online', () => {
        if (wait.size) void sync(onChange);
      });
    },
    account: () => !!ref,
    use: (k) => {
      if (k === name) return;
      name = k;
      lsRead();
    },
  };
}

/* ---------- 窓 ---------- */

export interface OpenOpts {
  /** デッキの名前（窓の題名の横に小さく） */
  title: string;
  /** 上限の区分（2つ以上なら区分ごとの行、そうでなければ「復習/日」の1行）。label が空なら key をそのまま出す */
  secs: { key: string; label?: string }[];
  value: LimDeck;
  /** アカウントに保存するか（ログインしていなければ「この端末に保存」と書く） */
  account: boolean;
  /** 新規/日の横の説明（ないときは「一覧の順に出す」。一問一答など、本ではないデッキもあるため。2026-12-29） */
  newHint?: string;
  onSave: (v: LimDeck) => void;
}

let dlg: HTMLDialogElement | null = null;

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
const field = (id: string, v: number | undefined, label: string) =>
  `<input id="${id}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="上限なし" aria-label="${esc(label)}" value="${isLim(v) ? v : ''}">`;

/** 「上限設定」の窓を開く */
/** 窓（上限設定・区分を選ぶ窓で同じものを使う） */
function theDialog(): HTMLDialogElement {
  if (!dlg) {
    const nd = document.createElement('dialog');
    nd.className = 'lim';
    nd.setAttribute('aria-labelledby', 'limH');
    // 開いたときは窓そのものに合わせる（最初の入力欄に合わせると、スマホでいきなりキーボードが出るため）
    nd.tabIndex = -1;
    nd.autofocus = true;
    // 窓の中のキー（A・S・D・Enter など）を、後ろのカードの操作に渡さない
    nd.addEventListener('keydown', (e) => e.stopPropagation());
    // 後ろ（暗いところ）を押したら閉じる（保存しない）
    nd.addEventListener('click', (e) => {
      if (e.target === nd) nd.close();
    });
    document.body.append(nd);
    dlg = nd;
  }
  return dlg;
}

/** 開いて、窓そのものに合わせる（スマホでいきなりキーボードが出ないように） */
function show(d: HTMLDialogElement): void {
  try {
    d.showModal();
  } catch {
    d.setAttribute('open', '');
  }
  if (document.activeElement instanceof HTMLInputElement && d.contains(document.activeElement)) document.activeElement.blur();
  if (!d.contains(document.activeElement)) d.focus();
}

export function openLimits(o: OpenOpts): void {
  const d = theDialog();
  const per = o.secs.length > 1;
  const nv = newOf(o.value);
  const rows = per
    ? `<p class="limsub">復習/日</p>` +
      o.secs
        .map((s, i) => {
          const lb = s.label || s.key || 'その他';
          return `<div class="limrow"><label for="limR${i}">${esc(lb)}</label>${field('limR' + i, o.value.r?.[s.key], '復習/日 ' + lb)}</div>`;
        })
        .join('')
    : `<div class="limrow limtop"><label for="limR0"><b>復習/日</b></label>${field('limR0', o.value.r?.[ALL], '復習/日')}</div>`;
  d.innerHTML =
    // novalidate：全角の数字（「１０」）も読むので、pattern（数字のキーボードを出すため）で保存を止めない
    `<form method="dialog" novalidate><h2 id="limH">上限設定<small>${esc(o.title)}</small></h2><div class="limbody">` +
    `<div class="limrow limtop"><label for="limN"><b>新規/日</b><span class="limhint">${esc(o.newHint ?? '一覧の順に出す')}</span></label>${field('limN', nv < NOLIM ? nv : undefined, '新規/日')}</div>` +
    rows +
    `</div><p class="limnote">空欄は上限なし。` +
    (per ? '「今日」に出る復習の上限は、区分の数の合計（1つでも空欄なら上限なし）。' : '') +
    (o.account ? '数字はアカウントに保存（どの端末でも同じ）。' : 'ログインしていないため、この端末だけに保存します。') +
    `</p><div class="limbtns"><button type="button" class="limno">やめる</button><button type="submit" class="limok">保存</button></div></form>`;
  const form = d.querySelector('form') as HTMLFormElement;
  const num = (id: string) => readNum((d.querySelector('#' + id) as HTMLInputElement).value);
  (d.querySelector('.limno') as HTMLButtonElement).onclick = () => d.close();
  form.onsubmit = (e) => {
    e.preventDefault();
    const n = num('limN');
    const r: Record<string, number> = {};
    (per ? o.secs : [{ key: ALL }]).forEach((s, i) => {
      const v = num('limR' + i);
      if (v !== null && v < NOLIM) r[s.key] = v;
    });
    d.close();
    o.onSave({ n: n === null ? NOLIM : n, r });
  };
  show(d);
}

/* ---------- 区分・定着度を選ぶ1行（docs/DESIGN.md「暗記カードのページ」） ----------
   区分・定着度のチップの行（鉄壁の区分だとスマホで3段）を、「すべて ▾」の1つのボタンにたたむ（本人の希望・2026-12-21「1行にたたむ」「定着度も同じに」。
   2つの行は縦に並べる）。押すと選ぶ窓が出る。
   2026-12-26 から複数選べる（本人の希望「暗記カードも複数選択可能にして、見た目をそっちと統一」「色変えずにチェックが付くだけでいい」）：
   行を押すと右に ✓ が付く・外れる（文字の色・太さは変えない）。「すべて」で全部外す。「決める」で切りかえて閉じ、「やめる」・窓の外・Esc は変えずに閉じる。
   共通テスト過去問演習の設問別の「分野」「種類」も同じ形の窓（kyotsu-kakomon の src/app.js の openChoiceF）。選んだものは保存しない
   （同じ学習日のうちにこのタブを開き直したときだけ戻す。ページの viewBack） */

export interface ChoiceItem {
  label: string;
  /** 枚数（窓の右端に「n枚」） */
  count: number;
  /** 空文字は「すべて」 */
  value: string;
}

export interface ChoiceOpts {
  /** 何を選ぶか（窓の題名。「区分」「定着度」） */
  name: string;
  /** デッキの名前（窓の題名の横に小さく。上限設定と同じ） */
  title: string;
  /** 先頭が「すべて」（value は空文字） */
  items: ChoiceItem[];
  /** 選んでいるもの（空＝すべて） */
  values: string[];
  onPick: (values: string[]) => void;
}

const CHEVRON =
  '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5"/></svg>';
const CHECK =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';

/** 選んでいるもののうち、今のデッキにあるもの（items の順。別のデッキで選んだまま等の、ないものは外す） */
function picked(items: ChoiceItem[], values: readonly string[] | undefined): ChoiceItem[] {
  const vs = values || [];
  return items.filter((it, i) => i > 0 && it.value && vs.includes(it.value));
}

/** 絞り込みに当てはまるか（ページの basePool・pool で使う）。sel が空（または無し）なら「すべて」 */
export function inPick(sel: readonly string[] | string | undefined, v: string | undefined): boolean {
  if (!sel || !sel.length) return true;
  return typeof sel === 'string' ? sel === v : sel.includes(v ?? '');
}

/** 選んだものの名前：1つ、またはつないで10字以内ならつなぐ（「学習中・未学習」）。長ければ「区分2つ」 */
export function pickText(labels: readonly string[], name: string): string {
  const joined = labels.join('・');
  return labels.length <= 1 || joined.length <= 10 ? joined : name + labels.length + 'つ';
}

/** ふつうの画面のボタンの文字：「すべて」、1つなら「#21〜#30（746）」、2つ以上は「学習中・未学習（1444）」、
 * つないで10字を超えるときは「区分2つ（1494）」（数は選んだものの合計） */
export function choiceLabel(items: ChoiceItem[], values: readonly string[], name = ''): string {
  const hit = picked(items, values);
  if (!hit.length) return 'すべて';
  const n = hit.reduce((a, it) => a + it.count, 0);
  return `${pickText(hit.map((it) => it.label || 'その他'), name)}（${n}）`;
}

/** box の中を「すべて ▾」のボタン1つにする。絞っているときは、選んだチップと同じ青 */
export function choiceButton(box: HTMLElement, o: ChoiceOpts): void {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pickbtn';
  b.setAttribute('aria-haspopup', 'dialog');
  const lb = choiceLabel(o.items, o.values, o.name);
  b.setAttribute('aria-pressed', String(picked(o.items, o.values).length > 0));
  b.setAttribute('aria-label', `${o.name}：${lb}（押すと選ぶ）`);
  b.innerHTML = `<span>${esc(lb)}</span>${CHEVRON}`;
  b.onclick = () => openChoice(o);
  box.replaceChildren(b);
}

/** 選ぶ窓：1行に1つ、右端に枚数。行を押すと ✓ が付く・外れる（「すべて」で全部外す）。「やめる｜決める」 */
export function openChoice(o: ChoiceOpts): void {
  const d = theDialog();
  let cur = picked(o.items, o.values).map((it) => it.value);
  const rows = () =>
    o.items
      .map((it, i) => {
        const on = i === 0 ? !cur.length : cur.includes(it.value);
        return (
          `<button type="button" class="pickrow" role="checkbox" data-i="${i}" aria-checked="${on}">` +
          `<span class="picklb">${esc(it.label || 'その他')}</span><span class="pickn">${it.count}枚</span><span class="pickck">${on ? CHECK : ''}</span></button>`
        );
      })
      .join('');
  d.innerHTML =
    `<form method="dialog"><h2 id="limH">${esc(o.name)}<small>${esc(o.title)}</small></h2><div class="limbody">${rows()}</div>` +
    `<div class="limbtns"><button type="button" class="limno">やめる</button><button type="button" class="limok">決める</button></div></form>`;
  const body = d.querySelector('.limbody') as HTMLElement;
  body.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.pickrow');
    if (!b) return;
    const i = Number(b.dataset.i);
    const it = o.items[i];
    if (!it) return;
    if (i === 0) cur = [];
    else if (cur.includes(it.value)) cur = cur.filter((v) => v !== it.value);
    else cur = o.items.filter((x, j) => j > 0 && (cur.includes(x.value) || j === i)).map((x) => x.value);
    // 行は作り直さず、✓ だけ付け外す（押した行のフォーカス・窓のスクロールをそのままに）
    body.querySelectorAll<HTMLButtonElement>('.pickrow').forEach((r) => {
      const j = Number(r.dataset.i);
      const on = j === 0 ? !cur.length : cur.includes(o.items[j]?.value ?? '');
      r.setAttribute('aria-checked', String(on));
      (r.querySelector('.pickck') as HTMLElement).innerHTML = on ? CHECK : '';
    });
  };
  (d.querySelector('.limno') as HTMLButtonElement).onclick = () => d.close();
  (d.querySelector('.limok') as HTMLButtonElement).onclick = () => {
    const before = picked(o.items, o.values).map((it) => it.value);
    d.close();
    if (cur.join('\n') !== before.join('\n')) o.onPick(cur);
  };
  show(d);
}
