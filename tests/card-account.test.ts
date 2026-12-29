import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY, copyOnce, deviceStore, mergeTab, offline, overlaps, retry, uidsOn, waitOf, type Ls, type Recs } from '../src/lib/cardAccount';

// 暗記カードの記録を端末とアカウントに置くところ（2026-12-29。単語帳のバグ：別の人の記録が混ざる・電波が弱いと送られない・2つのタブで消える）。
// 本人の約束「いかなるデータも絶対消えない」：どの場合も、前からある控えが消えない・書きかわらないことを確かめる
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon'] as const;
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa', B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const T = 1_798_000_000_000;

/** 端末の保存の代わり。full にすると、いっぱいで書けない（文字なら、その名前だけ書けない） */
function device(init: Record<string, unknown> = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const d = {
    full: false as boolean | string,
    m,
    ls: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (d.full === true || (d.full && k.includes(d.full))) throw new Error('QuotaExceededError');
        m.set(k, String(v));
      },
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    } as Ls,
    json: (k: string) => JSON.parse(m.get(k) ?? 'null') as Record<string, { last?: number }> | null,
  };
  return d;
}
const X = 'x-cards';
const rec = (last: number, more: Record<string, unknown> = {}) => ({ last, iv: 3, due: last + 1, ...more });
/** ページを開いて、アカウント（recs）を読むところまで */
function open(d: ReturnType<typeof device>, who: string, at = T) {
  const st = deviceStore(X, who, d.ls, at);
  const { srs, undone } = st.load();
  return { st, srs, undone, link: (uid: string, recs: Recs = {}) => st.settle(uid, recs, srs, undone) };
}

describe('端末の控え：1人で使っている端末は、前と同じ名前のまま', () => {
  it('前の版の控え（〇〇-cards-v1・〇〇-cards-undone）をそのまま読み書きする', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, [X + '-undone']: { b: 5 }, ['anki-member:' + A]: {} });
    const p = open(d, A);
    expect(p.srs).toEqual({ a: rec(1) });
    expect(p.undone).toEqual({ b: 5 });
    expect(p.link(A, { a: rec(1) })).toBe(false);
    p.srs.c = rec(9);
    expect(p.st.save(p.srs, p.undone)).toBe(true);
    expect(d.json(X + '-v1')).toEqual({ a: rec(1), c: rec(9) });
    expect(d.json(X + '-owner')).toEqual({ uid: A, at: T });
    expect([...d.m.keys()].filter((k) => k.startsWith(X)).sort()).toEqual([X + '-owner', X + '-undone', X + '-v1']);
  });
  it('控えがアカウントとまったく重ならなくても、ほかの人が使った跡がなければその人のもの（まだ送っていない記録を失わない）', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, ['anki-member:' + A]: {} });
    const p = open(d, A);
    expect(p.link(A, { z: rec(3) })).toBe(false);
    expect(p.srs).toEqual({ a: rec(1) });
    expect(p.st.slot()).toBe('');
  });
  it('端末の保存が使えない・形がこわれている控えでも動き、こわれた控えは別の名前で残す', () => {
    const none = deviceStore(X, A, null, T);
    const n = none.load();
    expect(n).toEqual({ srs: {}, undone: {} });
    expect(none.save(n.srs, n.undone)).toBe(false);
    expect(none.settle(A, {}, n.srs, n.undone)).toBe(false);
    for (const raw of ['{"a":{"last":1', '[{"last":1}]', '"a"', 'null']) {
      const d = device({ [X + '-v1']: raw, [X + '-undone']: raw });
      const p = open(d, A);
      expect(p.srs).toEqual({});
      expect(p.undone).toEqual({});
      expect(d.m.get(X + '-v1-broken-' + T)).toBe(raw);
    }
  });
  it('いっぱいで書けなければ false（前の控えはそのまま）', () => {
    const d = device({ [X + '-v1']: { a: rec(1) } });
    const p = open(d, A);
    p.srs.b = rec(2);
    d.full = true;
    expect(p.st.save(p.srs, p.undone)).toBe(false);
    expect(d.json(X + '-v1')).toEqual({ a: rec(1) });
    d.full = false;
    expect(p.st.save(p.srs, p.undone)).toBe(true);
    expect(d.json(X + '-v1')).toEqual({ a: rec(1), b: rec(2) });
  });
});

describe('同じ端末で別の人がログインしたとき', () => {
  const two = { ['anki-member:' + A]: {}, ['anki-member:' + B]: {} };

  it('前の人の控えは混ぜず、書きかえない。次に開いたときも別々', () => {
    const d = device({ [X + '-v1']: { a: rec(1), a2: rec(2) }, ...two });
    const before = d.m.get(X + '-v1');
    const b = open(d, B);
    expect(b.link(B, { z: rec(3) })).toBe(true);
    expect(b.srs).toEqual({});   // このあと、アカウントの記録（z）を取り込む
    expect(b.st.slot()).toBe(':' + B);
    b.srs.z = rec(3);
    b.st.save(b.srs, b.undone);
    expect(d.m.get(X + '-v1')).toBe(before);
    expect(d.json(X + '-v1:' + B)).toEqual({ z: rec(3) });
    // 前の人：控えもアカウントも前のまま
    const a = open(d, A);
    expect(a.srs).toEqual({ a: rec(1), a2: rec(2) });
    expect(a.link(A, { a: rec(1) })).toBe(false);
    expect(d.json(X + '-owner')).toEqual({ uid: A, at: T });
    // 次の人：はじめから自分の控えを読む（電波がなくても）
    const again = open(d, B);
    expect(again.st.slot()).toBe(':' + B);
    expect(again.srs).toEqual({ z: rec(3) });
    expect(again.link(B, { z: rec(3) })).toBe(false);
  });
  it('前の人がまだこの版で開いていなくても、2回目からは自分の控えのまま', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, ...two });
    const b = open(d, B);
    b.link(B, { z: rec(3) });
    b.srs.z = rec(3);
    b.st.save(b.srs, b.undone);
    const again = open(d, B, T + 10);
    expect(again.link(B, { z: rec(3) })).toBe(false);
    expect([again.st.slot(), again.srs]).toEqual([':' + B, { z: rec(3) }]);
    expect(d.json(X + '-v1')).toEqual({ a: rec(1) });
  });
  it('持ち主が決まったあとに、はじめて別の人がログインした', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, ['anki-member:' + A]: {} });
    open(d, A).link(A, { a: rec(1) });
    const b = open(d, B, T + 10);
    expect(b.st.slot()).toBe(':' + B);
    expect(b.srs).toEqual({});
    b.srs.b = rec(T + 20);   // 電波が届く前に解いた分
    b.st.save(b.srs, b.undone);
    expect(b.link(B, {})).toBe(true);
    expect(b.srs).toEqual({ b: rec(T + 20) });
    expect(d.json(X + '-v1')).toEqual({ a: rec(1) });
    expect(open(d, B, T + 30).link(B, {})).toBe(false);
  });
  it('だれか分からないうちに解いた分は、分かったあとにその人の控えへ移る', () => {
    const d = device({ [X + '-v1']: { a: rec(1), k: rec(2) }, [X + '-owner']: { uid: A, at: 5 }, [X + '-v1:' + B]: { k: rec(4), p: rec(5) }, [X + '-owner:' + B]: { uid: B, at: 6 }, [X + '-undone']: { q: 1 }, [X + '-undone:' + B]: { r: 2 } });
    const b = open(d, '', T);
    expect(b.srs).toEqual({ a: rec(1), k: rec(2) });
    b.srs.k = rec(T + 1);
    b.srs.n = rec(T + 2);
    b.st.save(b.srs, b.undone);   // 分かるまでは、はじめの人の控えに書かれる
    expect(b.link(B, {})).toBe(true);
    expect(b.srs).toEqual({ k: rec(T + 1), n: rec(T + 2), p: rec(5) });
    expect(b.undone).toEqual({ r: 2 });
    expect(d.json(X + '-v1:' + B)).toEqual({ k: rec(T + 1), n: rec(T + 2), p: rec(5) });
    expect(d.json(X + '-v1')).toEqual({ a: rec(1), k: rec(2) });   // はじめの人の控えは、開く前のとおり
  });
  it('持ち主の覚えがこわれていたら、まだ決まっていないものとして決め直す（控えは減らない）', () => {
    for (const own of ['{', '[]', '{"uid":5}', '{"uid":""}', '{"at":5}']) {
      const d = device({ [X + '-v1']: { a: rec(1) }, [X + '-owner']: own, ['anki-member:' + A]: {} });
      const p = open(d, A);
      expect(p.srs).toEqual({ a: rec(1) });
      expect(p.link(A)).toBe(false);
      expect(d.json(X + '-owner')).toEqual({ uid: A, at: T });
      expect(d.json(X + '-v1')).toEqual({ a: rec(1) });
    }
  });
  it('解いた分をまだ端末に書いていないときに、別の人だと分かった：その人の控えにだけ書く', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, [X + '-owner']: { uid: A, at: 5 } });
    const b = open(d, '', T);
    b.srs.n = rec(T + 2);
    expect(b.link(B, {})).toBe(true);
    expect(d.json(X + '-v1:' + B)).toEqual({ n: rec(T + 2) });
    expect(d.json(X + '-v1')).toEqual({ a: rec(1) });
  });
  it('分かる前に解いた分を移せない（端末がいっぱい）ときは、前の控えにも残しておく', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, [X + '-owner']: { uid: A, at: 5 } });
    const b = open(d, '', T);
    b.srs.n = rec(T + 2);
    b.st.save(b.srs, b.undone);
    d.full = true;
    expect(b.link(B, {})).toBe(true);
    expect(b.srs).toEqual({ n: rec(T + 2) });
    expect(d.json(X + '-v1')).toEqual({ a: rec(1), n: rec(T + 2) });
    d.full = false;
    b.st.save(b.srs, b.undone);   // 空きができたら、その人の控えに書く
    expect(d.json(X + '-v1:' + B)).toEqual({ n: rec(T + 2) });
  });
  it('前の版で混ざっていた人は、混ざっていたときまでの控えを1回だけ引き継ぐ（送っていない分を失わない）', () => {
    // A と B が前の版で同じ端末を使っていて、端末の控えには2人の記録が混ざっている。b2 は B がまだ送っていない分
    // old は解いた時刻のない古い記録、e は A が開いたちょうどの時刻のもの
    const mixed: Record<string, Record<string, unknown>> = { a: rec(1), b: rec(2), b2: rec(3), old: { iv: 3 }, e: rec(T) };
    const d = device({ [X + '-v1']: mixed, ...two });
    open(d, A).link(A, { a: rec(1), b: rec(2) });
    const b = open(d, B, T + 10);
    b.srs.n = rec(T + 11);   // 電波が届く前に解いた分。先に控えができていても、引き継ぎは行う
    b.st.save(b.srs, b.undone);
    b.undone.u = 7;
    expect(b.link(B, { a: rec(1), b: rec(2) })).toBe(true);
    expect(b.srs).toEqual({ ...mixed, n: rec(T + 11) });
    expect(b.undone).toEqual({ u: 7 });
    expect(d.json(X + '-undone:' + B)).toEqual({ u: 7 });
    expect(d.json(X + '-owner:' + B)).toEqual({ uid: B, at: T + 10 });
    // そのあと A が解いた分は、B には入らない
    const a = open(d, A, T + 20);
    a.srs.a = rec(T + 21);
    a.st.save(a.srs, a.undone);
    const b3 = open(d, B, T + 30);
    expect(b3.link(B, { b: rec(2) })).toBe(false);
    expect(b3.srs.a).toEqual(rec(1));
  });
  it('引き継ぐときも、その人の控えにあとから解いた記録があれば、そちらを残す', () => {
    const d = device({ [X + '-v1']: { b: rec(2), b2: rec(3) }, [X + '-owner']: { uid: A, at: 5 } });
    const off = open(d, B, T + 10);   // 電波がなく、アカウントを読めないまま閉じた
    off.srs.b = rec(T + 12);
    off.st.save(off.srs, off.undone);
    const b = open(d, '', T + 20);
    expect(b.link(B, { b: rec(2) })).toBe(true);
    expect(b.srs).toEqual({ b: rec(T + 12), b2: rec(3) });
    expect(d.json(X + '-v1')).toEqual({ b: rec(2), b2: rec(3) });
  });
  it.each(['-v1:', '-undone:'])('引き継いだ分を端末に書けなければ（%s）、しるしを付けず、次に開いたときにもう一度引き継ぐ', (name) => {
    const d = device({ [X + '-v1']: { b: rec(2), b2: rec(3) }, [X + '-owner']: { uid: A, at: 5 } });
    d.full = name;
    const b = open(d, B, T + 10);
    expect(b.link(B, { b: rec(2) })).toBe(true);
    expect(d.json(X + '-owner:' + B)).toBeNull();
    d.full = false;
    const again = open(d, B, T + 20);
    expect(again.link(B, { b: rec(2) })).toBe(true);
    expect(again.srs).toEqual({ b: rec(2), b2: rec(3) });
    expect(d.json(X + '-owner:' + B)).toEqual({ uid: B, at: T + 20 });
  });
  it('控えを入れかえても、消える記録は端末のどこにもない', () => {
    const d = device({ [X + '-v1']: { a: rec(1) }, ...two });
    const keep = new Map(d.m);
    const b = open(d, B);
    b.link(B, {});
    b.srs.b = rec(9);
    b.st.save(b.srs, b.undone);
    b.st.saveUndone(b.undone);
    for (const [k, v] of keep) expect(d.m.get(k)).toBe(v);
  });
  it('uidsOn：人ごとの名前から uid を拾う。記録の名前や短いものは拾わない', () => {
    const d = device({ ['anki-member:' + A]: '1', ['kobun330-key:' + B]: 'k', ['ks:inkw:' + B + ':x']: '1', [X + '-v1']: '{}', 'kk:theme': 'dark', 'kk:short:recs': '1' });
    expect([...uidsOn(d.ls)].sort()).toEqual([A, B]);
  });
  it('overlaps：同じカードを同じ時刻に解いた記録があるか', () => {
    expect(overlaps({ a: rec(1) }, { a: rec(1) })).toBe(true);
    expect(overlaps({ a: rec(1) }, { a: rec(2), b: rec(1) })).toBe(false);
    expect(overlaps({ a: {} }, { a: {} })).toBe(false);
  });
});

describe('同じページを2つのタブで開いたとき', () => {
  it('先に解いた分が、あとのタブの控えで消えない', () => {
    const d = device({ [X + '-v1']: { a: rec(1), b: rec(1) } });
    const t1 = open(d, A), t2 = open(d, A);
    t1.srs.a = rec(10);
    t1.st.save(t1.srs, t1.undone);
    t2.srs.b = rec(11);
    t2.st.save(t2.srs, t2.undone);
    expect(d.json(X + '-v1')).toEqual({ a: rec(10), b: rec(11) });
    expect(t2.srs).toEqual({ a: rec(10), b: rec(11) });
    expect(t1.st.isMine(X + '-v1')).toBe(true);
    expect(t1.st.isMine(X + '-undone')).toBe(false);
    expect(t1.st.pull(t1.srs, t1.undone)).toBe(true);
    expect(t1.srs).toEqual({ a: rec(10), b: rec(11) });
    expect(t1.st.pull(t1.srs, t1.undone)).toBe(false);   // 変わっていなければ何もしない
  });
  it('同じカードを両方で解いたら、あとに解いたほう', () => {
    const d = device({ [X + '-v1']: {} });
    const t1 = open(d, A), t2 = open(d, A);
    t2.srs.a = rec(20, { iv: 7 });
    t2.st.save(t2.srs, t2.undone);
    t1.srs.a = rec(10);
    t1.st.save(t1.srs, t1.undone);
    expect(d.json(X + '-v1')).toEqual({ a: rec(20, { iv: 7 }) });
  });
  it('片方で「1つ戻る」をしたら、もう片方も前の記録に戻る（はじめてのカードは記録がなくなる）', () => {
    const d = device({ [X + '-v1']: { a: rec(1) } });
    const t1 = open(d, A), t2 = open(d, A);
    t1.srs.a = rec(10);
    t1.srs.n = rec(11);
    t1.st.save(t1.srs, t1.undone);
    t2.st.pull(t2.srs, t2.undone);
    expect(t2.srs).toEqual({ a: rec(10), n: rec(11) });
    t1.srs.a = rec(1);
    delete t1.srs.n;
    Object.assign(t1.undone, { a: 10, n: 11 });
    t1.st.saveUndone(t1.undone);
    t1.st.save(t1.srs, t1.undone);
    expect(t2.st.pull(t2.srs, t2.undone)).toBe(true);
    expect(t2.srs).toEqual({ a: rec(1) });
    expect(t2.undone).toEqual({ a: 10, n: 11 });
    // もう片方がそのあと書いても、取り消した記録は戻らない
    t2.srs.z = rec(30);
    t2.st.save(t2.srs, t2.undone);
    expect(d.json(X + '-v1')).toEqual({ a: rec(1), z: rec(30) });
  });
  it('取り消しの覚えも、もう片方の分を消さない', () => {
    const d = device({});
    const t1 = open(d, A), t2 = open(d, A);
    t1.undone.a = 10;
    t1.st.saveUndone(t1.undone);
    t2.undone.b = 20;
    t2.st.saveUndone(t2.undone);
    expect(d.json(X + '-undone')).toEqual({ a: 10, b: 20 });
    // 古くなった覚えを消した（pruneUndone）ときは、消したまま
    const t3 = open(d, A);
    delete t3.undone.a;
    t3.st.saveUndone(t3.undone);
    expect(d.json(X + '-undone')).toEqual({ b: 20 });
  });
  it('mergeTab：取り消したのと違う記録（あとに解き直した・もっと前の記録しかない）は消さない', () => {
    const srs: Recs = { a: rec(30), b: rec(5) }, undone = {};
    expect(mergeTab(srs, undone, {}, { a: 10, b: 10 })).toBe(false);
    expect(srs).toEqual({ a: rec(30), b: rec(5) });
    expect(undone).toEqual({ a: 10, b: 10 });
  });
  it('mergeTab：この画面で取り消した記録は、ほかのタブの控えに残っていても足さない。解いた時刻のない古い記録は足す', () => {
    const srs: Recs = {}, undone = { a: 10 };
    expect(mergeTab(srs, undone, { a: rec(10) }, {})).toBe(false);
    expect(srs).toEqual({});
    expect(mergeTab(srs, undone, { a: rec(11), old: { iv: 3 } }, {})).toBe(true);
    expect(srs).toEqual({ a: rec(11), old: { iv: 3 } });
  });
});

describe('つながるまで・送れるまでくり返す（retry）', () => {
  const g = globalThis as unknown as Record<string, unknown>;
  let on: Record<string, () => void>;
  beforeEach(() => {
    vi.useFakeTimers();
    on = {};
    g.window = { addEventListener: (n: string, f: () => void) => (on[n] = f) };
    g.document = { addEventListener: (n: string, f: () => void) => (on[n] = f), visibilityState: 'visible' };
  });
  afterEach(() => {
    vi.useRealTimers();
    delete g.window;
    delete g.document;
  });

  it('失敗したら 10秒・20秒・40秒…5分までの間をあけてもう一度。うまくいったらやめる', async () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(waitOf)).toEqual([10e3, 20e3, 40e3, 80e3, 160e3, 300e3, 300e3]);
    let n = 0, bad = 0;
    const r = retry(async () => { if (++n < 3) throw new Error(); }, () => bad++);
    await r.now();
    expect([n, bad, r.ok()]).toEqual([1, 1, false]);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(n).toBe(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect([n, bad, r.ok()]).toEqual([3, 2, true]);
    on.online();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(n).toBe(3);
  });
  it('電波が戻った・画面に戻ったら、すぐもう一度。動いている途中なら重ねない', async () => {
    let n = 0;
    let end: (e?: unknown) => void = () => {};
    const r = retry(() => { n++; return new Promise<void>((ok, ng) => (end = (e) => (e ? ng(e) : ok()))); }, () => {});
    void r.now();
    on.online();   // まだ1回目の途中（失敗していない）
    expect(n).toBe(1);
    end(new Error());
    await vi.advanceTimersByTimeAsync(0);
    on.online();
    expect(n).toBe(2);
    on.visibilitychange();
    void r.now();
    expect(n).toBe(2);
    end(new Error());
    await vi.advanceTimersByTimeAsync(0);
    on.visibilitychange();
    expect(n).toBe(3);
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.ok()).toBe(true);
  });
  it('offline：つながらない失敗だけ', () => {
    expect(offline({ code: 'unavailable' })).toBe(true);
    expect(offline({ code: 'permission-denied' })).toBe(false);
    expect(offline(new Error('x'))).toBe(false);
    expect(offline(null)).toBe(false);
  });
});

describe('はじめて書く前の写し（copyOnce）', () => {
  const account = (docs: Record<string, unknown>) => {
    const store: Record<string, unknown> = { ...docs };
    const wrote: string[] = [];
    let off = false;
    return {
      store,
      wrote,
      cut: (v: boolean) => (off = v),
      of: (name: string) => ({
        get: async () => ({ exists: name in store, data: () => store[name] }),
        set: async (d: unknown) => {
          if (off) throw new Error('offline');
          wrote.push(name);
          store[name] = d;
        },
      }),
    };
  };
  const snaps = [{ exists: true, data: () => ({ cards: { a: rec(1) }, updated: 5 }) }, { exists: false, data: () => undefined }];

  it('アカウントの記録をそのまま別の文書に写す。元の文書は書かない。1回だけ', async () => {
    const d = device(), ac = account({ 'srs-0': { cards: { a: rec(1) }, updated: 5 } });
    await copyOnce(ac.of, snaps, 'f:' + A, d.ls);
    expect(ac.store[COPY + '-srs-0']).toEqual({ cards: { a: rec(1) }, updated: 5 });
    expect(ac.store[COPY]).toMatchObject({ n: 1 });
    expect(ac.wrote).toEqual([COPY + '-srs-0', COPY]);
    // 同じ端末ではもう見ない。別の端末でも、しるしがあれば写し直さない
    const seen = vi.fn(ac.of);
    await copyOnce(seen, [{ exists: true, data: () => ({ cards: {} }) }], 'f:' + A, d.ls);
    expect(seen).not.toHaveBeenCalled();
    await copyOnce(ac.of, [{ exists: true, data: () => ({ cards: {} }) }], 'f:' + A, device().ls);
    expect(ac.wrote).toHaveLength(2);
    expect(ac.store[COPY + '-srs-0']).toEqual({ cards: { a: rec(1) }, updated: 5 });
  });
  it('写せなくても例外にせず、次に開いたときにもう一度写す。返事がなければ待ち続けない', async () => {
    const d = device(), ac = account({});
    ac.cut(true);
    await copyOnce(ac.of, snaps, 'f', d.ls);
    expect(ac.wrote).toEqual([]);
    expect(d.m.size).toBe(0);
    ac.cut(false);
    await copyOnce(ac.of, snaps, 'f', d.ls);
    expect(ac.wrote).toEqual([COPY + '-srs-0', COPY]);
    const hang = () => ({ get: () => new Promise<never>(() => {}), set: async () => {} });
    await copyOnce(hang, snaps, 'g', d.ls, 5);
  });
});
