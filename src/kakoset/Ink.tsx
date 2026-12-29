import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  anchorStroke,
  canDraw,
  fingerScrolls,
  fitOf,
  inkFits,
  mergeStrokes,
  offsetOf,
  PEN_COLOR,
  PEN_NAME,
  PEN_WIDTH,
  PENS,
  penStillDown,
  placed,
  PW,
  touches,
  type Fit,
  type Mode,
  type Pen,
  type Stroke,
  type Tool,
} from './ink';
import type { PageFit, PageInk } from './pageFit';
import { archiveInk, dropInkLocal, dropInkWait, inkId, loadArchive, loadInk, readInkLocal, readInkWait, saveInk, saveInkLocal, saveInkWait, syncInkWait } from './inkStore';
import { errText } from '../lib/errText';

/**
 * 問題文への書き込み（手書き）。共通テスト過去問演習のサイトの書き込みと同じ使い勝手（本人の希望・2026-12-09）。
 * - 「読む」：何でも書かない。ペン（Apple Pencil など）でも指でもスクロール（本人の希望・2026-12-26。それまではペンだけ書けた）
 * - 「書く」：指・マウスでも書ける（その間、問題文の上では指でスクロールしない）
 *   ただし、ペンを1回でも使った端末では、指はスクロール・2本指の拡大になり、書けるのはペンとマウスだけ
 *   （本人の希望・2026-12-24）。指でも書きたいときは、そのときだけ出る「指でも書く」を押す
 * - 黒・赤・青のペン、蛍光ペン、消しゴム（触れた線を1本ずつ消す）、全部消す（2回押す）、戻す・進める（Ctrl+Z・Ctrl+Shift+Z）
 * - 書いてから少し待って保存（src/kakoset/inkStore.ts）。保存先に入りきらないほど多いときと、電波がなくて前の書き込みを読めていないあいだは、この端末に残す。「白紙から解き直す」で前の回の書き込みをしまい、記録の欄から読むだけで見られる
 * 計算（座標・段落への結びつけ・消しゴム）は src/kakoset/ink.ts。
 * 読む・書くと選んだペン、ペンを使ったことがあるか、「指でも書く」は、この端末だけに覚える
 * （localStorage の ks:pmode・ks:pen・ks:pencil・ks:finger）。
 */

const LS = { mode: 'ks:pmode', pen: 'ks:pen', pencil: 'ks:pencil', finger: 'ks:finger' } as const;
/** 保存先に入りきらず、この端末に残したとき（共通テスト過去問演習と同じ文） */
const BIG_LOCAL = '書き込みが多いので、この端末だけに保存しました。少し消すとアカウントにも保存できます';
const BIG_FAIL = '書き込みが多すぎて保存できません。一部を消してください';
/** 保存先の書き込みを読めていないあいだに書いた分を、この端末に残したとき（共通テスト過去問演習と同じ文） */
const WAIT_LOCAL = '書き込みはこの端末に保存しました。電波が戻ったらアカウントにも保存します';
const WAIT_FAIL = '書き込みをまだ保存できていません。電波を確かめてください';
const TOOLS: Tool[] = [...PENS, 'e'];

/** 書き込みを段落に結びつけるときの段落（見出し・段落・図）。上から順に並ぶ */
const ANCHORS = '.ks-sec-h, .ks-sec-b > *, .ks-fig, .ks-fig-wait, .ks-fig-err';

function lsGet<T>(key: string, ok: (v: unknown) => v is T, init: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    return ok(v) ? v : init;
  } catch {
    return init;
  }
}
function lsSet(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // 覚えておけなくても、この画面のあいだは動く
  }
}
const isMode = (v: unknown): v is Mode => v === 'read' || v === 'write';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isTool = (v: unknown): v is Tool => typeof v === 'string' && (TOOLS as string[]).includes(v);

function strokePath(ctx: CanvasRenderingContext2D, p: number[], dy: number) {
  ctx.beginPath();
  ctx.moveTo(p[0], p[1] + dy);
  if (p.length === 2) ctx.lineTo(p[0] + 0.01, p[1] + dy);
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2;
    const my = (p[i + 1] + p[i + 3]) / 2 + dy;
    ctx.quadraticCurveTo(p[i], p[i + 1] + dy, mx, my);
  }
  if (p.length > 2) ctx.lineTo(p[p.length - 2], p[p.length - 1] + dy);
}

/** 線の太さ（座標の単位）。狭い画面でも細くなりすぎないよう、ペンは 1.6px より細くしない */
const lineW = (c: Pen, w: number, cssWidth: number) => (c === 'y' ? w : Math.max(w, (1.6 * PW) / (cssWidth || PW)));

function drawOne(ctx: CanvasRenderingContext2D, c: Pen, w: number, p: number[], dy: number, ink: string) {
  ctx.save();
  ctx.lineCap = c === 'y' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = c === 'k' ? ink : PEN_COLOR[c];
  ctx.lineWidth = w;
  strokePath(ctx, p, dy);
  ctx.stroke();
  ctx.restore();
}

type Live = { id: number; erase: boolean; before: Stroke[]; tops: number[]; fits: (Fit | null)[]; c: Pen; p: number[]; base: HTMLCanvasElement | null };

export type InkCtl = ReturnType<typeof useInk>;

/**
 * els（冊子のページの画像か、その読み込み中の枠。同じ InkArea の中）の上の書き込みの点を、ページごとに。
 * 画像の幅を 1 とした、画像の左上からの位置（src/kakoset/pageFit.ts の fitPages に渡す）
 */
export function inkOn(strokes: Stroke[], els: Element[]): PageInk[] {
  const wrap = els[0]?.closest('.ks-inkwrap');
  if (!wrap || !strokes.length) return els.map(() => []);
  const r = wrap.getBoundingClientRect();
  const all = [...wrap.querySelectorAll(ANCHORS)];
  return els.map((el) => {
    const a = all.indexOf(el);
    const b = (el.closest('.ks-figbox') ?? el).getBoundingClientRect();
    const left = ((b.left - r.left) / (r.width || 1)) * PW;
    const width = (b.width / (r.width || 1)) * PW || PW;
    return strokes.filter((s) => s.a === a).flatMap((s) => s.p.map((v, i) => (i % 2 ? v : v - left) / width));
  });
}

export function useInk(uid: string, setId: string, pid: string) {
  const id = inkId(setId, pid);
  const [mode, setModeS] = useState<Mode>(() => lsGet(LS.mode, isMode, 'read'));
  const [tool, setToolS] = useState<Tool>(() => lsGet(LS.pen, isTool, 'k'));
  const [pencil, setPencil] = useState(() => lsGet(LS.pencil, isBool, false));
  const [finger, setFingerS] = useState(() => lsGet(LS.finger, isBool, false));
  const [status, setStatus] = useState('');
  const [arch, setArch] = useState<number[]>([]);
  const [viewN, setViewN] = useState<number | null>(null);
  /** 読み込んだときの書き込み（書いている途中では変わらない）。紙の大きさを決めるのに使う（inkOn） */
  const [base, setBase] = useState<Stroke[]>([]);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const st = useRef({
    id,
    strokes: [] as Stroke[],
    view: null as Stroke[] | null,
    undo: [] as Stroke[][],
    redo: [] as Stroke[][],
    dirty: false,
    /** 保存先の書き込みを読めたか。読めるまでは保存先に書かない（前の書き込みを消さないため。inkStore.ts の saveInkWait） */
    ready: false,
    /** 読み込みに失敗した（電波がないなど）。電波が戻ったら読み直す */
    failed: false,
    timer: 0 as ReturnType<typeof setTimeout> | 0,
    wrap: null as HTMLDivElement | null,
    canvas: null as HTMLCanvasElement | null,
    live: null as Live | null,
    penDown: false,
    penAt: 0,
    mode,
    tool,
    pencil,
    finger,
    tok: 0,
  });
  st.current.mode = mode;
  st.current.tool = tool;
  st.current.pencil = pencil;
  st.current.finger = finger;

  /* ---------- 描く ---------- */
  /** 段落の上端（tops）と、縮尺と傾きを直して出しているページの直し方（fits。ほかの段落は null）。直したページの上端は、画像ではなく紙の上端 */
  const places = useCallback((): { tops: number[]; fits: (Fit | null)[] } => {
    const w = st.current.wrap;
    if (!w) return { tops: [], fits: [] };
    const r = w.getBoundingClientRect();
    const u = PW / (r.width || 1);
    const tops: number[] = [];
    const fits: (Fit | null)[] = [];
    for (const el of w.querySelectorAll<HTMLElement>(ANCHORS)) {
      const f = el.dataset.fit ? (JSON.parse(el.dataset.fit) as PageFit) : null;
      const b = (f ? (el.parentElement ?? el) : el).getBoundingClientRect();
      tops.push((b.top - r.top) * u);
      fits.push(f ? fitOf((b.left - r.left) * u, b.width * u, f, u) : null);
    }
    return { tops, fits };
  }, []);

  const sizeCanvas = useCallback(() => {
    const { wrap, canvas } = st.current;
    if (!wrap || !canvas) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w * h * dpr * dpr > 6e6) dpr = Math.sqrt(6e6 / (w * h)); // 長い問題でも重くなりすぎないように
    const cw = Math.max(1, Math.round(w * dpr));
    const ch = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
  }, []);

  const redraw = useCallback(() => {
    const { wrap, canvas, view, strokes, live } = st.current;
    if (!wrap || !canvas) return;
    sizeCanvas();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const s = canvas.width / PW;
    const { tops: ts, fits } = places();
    const ink = getComputedStyle(wrap).getPropertyValue('--text').trim() || PEN_COLOR.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const list = view ?? strokes;
    // 蛍光ペンを先に（ほかの線の下に）
    const cw = wrap.clientWidth;
    for (const x of list) if (x.c === 'y') drawOne(ctx, x.c, x.w, placed(x, fits), offsetOf(x, ts), ink);
    for (const x of list) if (x.c !== 'y') drawOne(ctx, x.c, lineW(x.c, x.w, cw), placed(x, fits), offsetOf(x, ts), ink);
    if (live && !live.erase) live.base = null;
  }, [sizeCanvas, places]);

  // 読み込んだ書き込みに合わせてページの大きさが変わったら（inkOn）、その位置で描き直す
  useEffect(() => {
    const t = requestAnimationFrame(redraw);
    return () => cancelAnimationFrame(t);
  }, [base, redraw]);

  const drawLive = useCallback(() => {
    const { canvas, live, wrap } = st.current;
    if (!canvas || !live || live.erase || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!live.base) {
      // 書き始めたときの絵をとっておき、その上に今の線だけを描き直す
      const b = document.createElement('canvas');
      b.width = canvas.width;
      b.height = canvas.height;
      b.getContext('2d')?.drawImage(canvas, 0, 0);
      live.base = b;
    }
    const s = canvas.width / PW;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(live.base, 0, 0);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const ink = getComputedStyle(wrap).getPropertyValue('--text').trim() || PEN_COLOR.k;
    drawOne(ctx, live.c, lineW(live.c, PEN_WIDTH[live.c], wrap.clientWidth), live.p, 0, ink);
  }, []);

  /* ---------- 保存 ---------- */
  const flush = useCallback(() => {
    const S = st.current;
    if (S.timer) clearTimeout(S.timer);
    S.timer = 0;
    if (!S.dirty) return;
    const myId = S.id;
    const upd = Date.now();
    if (!S.ready) {
      const ok = saveInkWait(uid, myId, S.strokes, upd);
      S.dirty = false;
      if (!ok) setStatus(WAIT_FAIL);
      else if (S.failed) setStatus(S.strokes.length ? WAIT_LOCAL : '');
      return;
    }
    // 保存先の1つのドキュメントに入りきらない（ink.ts の inkFits）：消えないようにこの端末に残す。
    // 開き直したときは loadInk がこの端末の分（新しいほう）を出し、少し消して入るようになれば保存先へ送る
    if (!inkFits(S.strokes)) {
      if (saveInkLocal(uid, myId, S.strokes, upd)) {
        S.dirty = false;
        dropInkWait(uid, myId, upd);
        setStatus(BIG_LOCAL);
      } else setStatus(BIG_FAIL);
      return;
    }
    S.dirty = false;
    // 保存できたことは出さない（失敗などの前の知らせを消すだけ）。送れたら、それより古いこの端末の控えを消す
    saveInk(uid, myId, S.strokes, upd).then(
      () => {
        dropInkLocal(uid, myId, upd);
        dropInkWait(uid, myId, upd);
        if (st.current.id === myId && !st.current.dirty) setStatus('');
      },
      (e: Error) => st.current.id === myId && setStatus('書き込みを保存できませんでした：' + errText(e)),
    );
  }, [uid]);

  const changed = useCallback(
    (before: Stroke[]) => {
      const S = st.current;
      S.undo.push(before);
      if (S.undo.length > 80) S.undo.shift();
      S.redo = [];
      S.dirty = true;
      if (S.timer) clearTimeout(S.timer);
      S.timer = setTimeout(flush, 900);
      bump();
    },
    [flush],
  );

  const setStrokes = useCallback(
    (next: Stroke[]) => {
      const before = st.current.strokes;
      st.current.strokes = next;
      changed(before);
      redraw();
    },
    [changed, redraw],
  );

  const undo = useCallback(() => {
    const S = st.current;
    if (S.view || !S.undo.length) return;
    S.redo.push(S.strokes);
    S.strokes = S.undo.pop() ?? [];
    S.dirty = true;
    if (S.timer) clearTimeout(S.timer);
    S.timer = setTimeout(flush, 900);
    bump();
    redraw();
  }, [flush, redraw]);
  const redo = useCallback(() => {
    const S = st.current;
    if (S.view || !S.redo.length) return;
    S.undo.push(S.strokes);
    S.strokes = S.redo.pop() ?? [];
    S.dirty = true;
    if (S.timer) clearTimeout(S.timer);
    S.timer = setTimeout(flush, 900);
    bump();
    redraw();
  }, [flush, redraw]);

  /* ---------- 問題が変わったら読み込む（前の問題の書き途中は先に保存） ---------- */
  useEffect(() => {
    const S = st.current;
    S.id = id;
    S.ready = false;
    S.failed = false;
    S.strokes = readInkWait(uid, id)?.s ?? []; // 前に、保存先を読めないあいだに書いた分
    S.view = null;
    S.undo = [];
    S.redo = [];
    S.dirty = false;
    S.live = null;
    setViewN(null);
    setArch([]);
    setBase(S.strokes);
    setStatus('');
    bump();
    redraw();
    let alive = true;
    let retry: ReturnType<typeof setTimeout> | 0 = 0;
    let wait = 5000;
    const load = () => {
      if (retry) clearTimeout(retry);
      retry = 0;
      loadInk(uid, id).then(
        (d) => {
          if (!alive || S.ready) return;
          S.ready = true;
          // 読み込む前に書いた分があれば、前の書き込みと合わせる（「元に戻す」で前の書き込みまで消えないように、戻す先にも足す）
          const mine = S.strokes;
          S.strokes = mergeStrokes(d.s, mine);
          S.undo = S.undo.map((u) => mergeStrokes(d.s, u));
          S.redo = S.redo.map((u) => mergeStrokes(d.s, u));
          if (S.live?.erase) S.live.before = mergeStrokes(d.s, S.live.before);
          if (!S.view) setBase(S.strokes);
          setArch(d.arch);
          if (S.failed) setStatus('');
          if (S.timer) clearTimeout(S.timer);
          S.timer = 0;
          // 保存先にない分（いま書いた分・この端末だけの書き込み）を送る。まだ入りきらなければ、この端末に残したままと知らせる
          S.dirty = mine.length > 0 || !!d.local;
          if (S.dirty) S.timer = setTimeout(flush, 900);
          else dropInkWait(uid, id);
          bump();
          redraw();
          void syncInkWait(uid, id);
        },
        (e: Error) => {
          if (!alive || S.ready) return;
          // 書いた分をこの端末に残したことをもう知らせていれば、そのまま
          if (!S.failed) setStatus('書き込みを読み込めませんでした：' + errText(e));
          S.failed = true;
          retry = setTimeout(load, wait);
          wait = Math.min(wait * 2, 60000);
          // 保存先を読めなくても、この端末の控えがあれば出す（このあと書いた分といっしょに保存される）
          const b = readInkLocal(uid, id);
          if (!b || S.strokes.length || S.undo.length) return;
          S.strokes = b.s;
          setBase(b.s);
          bump();
          redraw();
        },
      );
    };
    load();
    const online = () => {
      if (S.failed && !S.ready) load();
    };
    window.addEventListener('online', online);
    return () => {
      alive = false;
      if (retry) clearTimeout(retry);
      window.removeEventListener('online', online);
      flush();
    };
  }, [uid, id, flush, redraw]);

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        redo();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      document.removeEventListener('keydown', onKey);
    };
  }, [flush, undo, redo]);

  /* ---------- ペンの操作（問題文の欄に付ける） ---------- */
  const attach = useCallback(
    (wrap: HTMLDivElement, canvas: HTMLCanvasElement) => {
      const S = st.current;
      S.wrap = wrap;
      S.canvas = canvas;
      const pt = (e: PointerEvent): [number, number] => {
        const r = wrap.getBoundingClientRect();
        const u = PW / (r.width || 1);
        return [(e.clientX - r.left) * u, (e.clientY - r.top) * u];
      };
      const eraseAt = (p: [number, number]) => {
        const L = S.live;
        if (!L) return;
        const kept = S.strokes.filter((x) => !touches(x, L.tops, p, undefined, L.fits));
        if (kept.length !== S.strokes.length) {
          S.strokes = kept;
          redraw();
        }
      };
      const cancel = () => {
        const L = S.live;
        S.live = null;
        if (L?.erase && L.before.length !== S.strokes.length) changed(L.before);
        redraw();
      };
      const down = (e: PointerEvent) => {
        if (S.view || e.button > 0) return;
        if ((e.target as Element | null)?.closest?.('[data-noink]')) return; // 図の虫めがねなど、書き込みの上のボタン
        const pen = e.pointerType === 'pen';
        if (e.pointerType === 'touch' && S.penDown) return; // ペンで書いている間は、手のひらを無視
        if (e.pointerType === 'touch' && S.live) {
          cancel(); // 2本目の指：書くのをやめる（拡大・スクロールのため）
          return;
        }
        if (!canDraw(e.pointerType, S.mode, S.pencil, S.finger)) return;
        if (pen && S.live) cancel(); // 先に置いた手のひらの線は残さない
        e.preventDefault();
        try {
          wrap.setPointerCapture(e.pointerId);
        } catch {
          // つかめなくても書ける
        }
        if (pen) {
          S.penDown = true;
          S.penAt = Date.now();
        }
        const p = pt(e);
        const erase = S.tool === 'e';
        S.live = { id: e.pointerId, erase, before: S.strokes, ...places(), c: erase ? 'k' : (S.tool as Pen), p: [Math.round(p[0]), Math.round(p[1])], base: null };
        if (erase) eraseAt(p);
        else drawLive();
      };
      const move = (e: PointerEvent) => {
        // ペンが動いた時刻を覚える。画面から浮いて動いた（buttons が 0）なら離したとみなす（離したのを取りこぼしたとき）
        if (e.pointerType === 'pen' && S.penDown) {
          if (e.buttons) S.penAt = Date.now();
          else S.penDown = false;
        }
        const L = S.live;
        if (!L || e.pointerId !== L.id) return;
        const evs = e.getCoalescedEvents?.() ?? [e];
        for (const ev of evs.length ? evs : [e]) {
          const p = pt(ev);
          if (L.erase) {
            eraseAt(p);
            continue;
          }
          const n = L.p.length;
          const dx = p[0] - L.p[n - 2];
          const dy = p[1] - L.p[n - 1];
          if (dx * dx + dy * dy < 16) continue;
          L.p.push(Math.round(p[0]), Math.round(p[1]));
        }
        if (!L.erase) drawLive();
      };
      // ペンを離した。初めてペンを使った端末なら覚えて、次から指はスクロールにする（書いている途中では切り替えない）
      const penUp = () => {
        if (S.penDown && !S.pencil) {
          setPencil(true);
          lsSet(LS.pencil, true);
        }
        S.penDown = false;
      };
      const up = (e: PointerEvent) => {
        const L = S.live;
        if (e.pointerType === 'pen') penUp();
        if (!L || e.pointerId !== L.id) return;
        S.live = null;
        if (L.erase) {
          if (L.before.length !== S.strokes.length) changed(L.before);
          return;
        }
        const before = S.strokes;
        S.strokes = [...S.strokes, anchorStroke(L.c, PEN_WIDTH[L.c], L.p, L.tops, L.fits)];
        changed(before);
        redraw();
      };
      const cancelEv = (e: PointerEvent) => {
        if (e.pointerType === 'pen') penUp();
        if (S.live && e.pointerId === S.live.id) cancel();
      };
      // ペンを使う端末の「書く」（指はスクロール）：ペンで書いている間は、画面がスクロールしないように。
      // 「読む」はペンでもスクロールするので止めない。指でも書く「書く」は CSS の touch-action: none で止まっている
      const stylus = (e: TouchEvent) => {
        if (S.view || !e.cancelable) return;
        if (!fingerScrolls(S.mode, S.pencil, S.finger)) return;
        if (S.penDown && !penStillDown(e.touches, S.penAt, Date.now())) S.penDown = false; // ペンを離したのを取りこぼしていた（ink.ts）
        if (S.penDown) {
          e.preventDefault(); // touchType のないブラウザ（Android・Windows）のペンと、書いている間の手のひら
          return;
        }
        if ((e.target as Element | null)?.closest?.('[data-noink]')) return; // 虫めがねなどは、ペンでも押せる
        for (const t of Array.from(e.touches)) {
          if ((t as Touch & { touchType?: string }).touchType === 'stylus') {
            e.preventDefault();
            return;
          }
        }
      };
      // 「書く」のとき：問題文の中のボタン（図の文字での説明の箱など）は開け閉めしない
      // ただし拡大ボタンなど data-noink の付いたものはそのまま押せる
      const click = (e: MouseEvent) => {
        if ((e.target as Element | null)?.closest?.('[data-noink]')) return;
        if (S.mode === 'write' && !S.view) {
          e.preventDefault();
          e.stopPropagation();
        }
      };
      let raf = 0;
      const later = () => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!S.live) redraw();
        });
      };
      const ro = new ResizeObserver(later);
      ro.observe(wrap);
      wrap.addEventListener('load', later, true); // 図が読み込まれて段落が動いたら描き直す
      wrap.addEventListener('pointerdown', down);
      wrap.addEventListener('pointermove', move);
      wrap.addEventListener('pointerup', up);
      wrap.addEventListener('pointercancel', cancelEv);
      wrap.addEventListener('touchstart', stylus, { passive: false });
      wrap.addEventListener('touchmove', stylus, { passive: false });
      wrap.addEventListener('click', click, true);
      redraw();
      return () => {
        if (raf) cancelAnimationFrame(raf);
        ro.disconnect();
        if (S.live) cancel();
        wrap.removeEventListener('load', later, true);
        wrap.removeEventListener('pointerdown', down);
        wrap.removeEventListener('pointermove', move);
        wrap.removeEventListener('pointerup', up);
        wrap.removeEventListener('pointercancel', cancelEv);
        wrap.removeEventListener('touchstart', stylus);
        wrap.removeEventListener('touchmove', stylus);
        wrap.removeEventListener('click', click, true);
        if (S.wrap === wrap) {
          S.wrap = null;
          S.canvas = null;
        }
      };
    },
    [changed, drawLive, redraw, places],
  );

  /* ---------- 前の回の書き込み ---------- */
  /** 今の書き込みを n 番としてしまい、白紙にする。turn は画面に出す回数（記録を消していると n とは違う。logic.ts の inkNo） */
  const archive = (n: number, turn = n) => {
    const S = st.current;
    if (S.view) return;
    if (!S.ready) {
      // 前の書き込みを読めていないまましまうと、前の書き込みが消える
      setStatus('前の書き込みを読み込めていないので、まだしまえません。電波のある所で、もう一度押してください');
      return;
    }
    if (!inkFits(S.strokes)) {
      setStatus('書き込みが多すぎてしまえません。少し消してから、もう一度押してください');
      return;
    }
    if (S.timer) clearTimeout(S.timer);
    S.timer = 0;
    const s = S.strokes;
    S.strokes = [];
    S.undo = [];
    S.redo = [];
    S.dirty = false;
    setArch((a) => [...new Set([...a, n])].sort((x, y) => x - y));
    setStatus(`${turn}回目の書き込みをしまいました`);
    bump();
    redraw();
    const myId = S.id;
    dropInkWait(uid, myId);
    archiveInk(uid, myId, n, s).catch((e: Error) => {
      if (st.current.id === myId) setStatus('書き込みをしまえませんでした：' + errText(e));
    });
  };
  /** n 回目の書き込みを読むだけで出す（null で今の書き込みに戻る） */
  const view = (n: number | null) => {
    const S = st.current;
    const tok = ++S.tok;
    if (n == null) {
      S.view = null;
      setViewN(null);
      setBase(S.strokes);
      redraw();
      return;
    }
    flush();
    S.view = [];
    setViewN(n);
    redraw();
    loadArchive(uid, S.id, n).then(
      (s) => {
        if (st.current.tok !== tok) return;
        st.current.view = s;
        setBase(s);
        redraw();
      },
      (e: Error) => st.current.tok === tok && setStatus('前の書き込みを読み込めませんでした：' + errText(e)),
    );
  };

  const setMode = (m: Mode) => {
    setModeS(m);
    lsSet(LS.mode, m);
  };
  const setFinger = (on: boolean) => {
    setFingerS(on);
    lsSet(LS.finger, on);
  };
  const setTool = (t: Tool) => {
    setToolS(t);
    lsSet(LS.pen, t);
    if (mode !== 'write') setMode('write'); // ペンを選んだら「書く」に（共通テスト過去問演習と同じ）
  };
  const clearAll = () => {
    if (st.current.view || !st.current.strokes.length) return;
    setStrokes([]);
  };

  return {
    mode,
    tool,
    pencil,
    finger,
    fingerScroll: fingerScrolls(mode, pencil, finger),
    status,
    base,
    arch,
    viewN,
    hasInk: st.current.strokes.length > 0,
    canUndo: !viewN && st.current.undo.length > 0,
    canRedo: !viewN && st.current.redo.length > 0,
    setMode,
    setTool,
    setFinger,
    undo,
    redo,
    clearAll,
    archive,
    view,
    attach,
  };
}

/**
 * もう一方の見せ方（冊子を出しているときの文字版、文字版を出しているときの冊子）の書き込み。
 * あるかどうかの印、前の回の書き込みの入口、「白紙から解き直す」でいっしょにしまうのに使う。pid が null なら何もしない
 */
export function useOtherInk(uid: string, setId: string, pid: string | null) {
  const id = pid ? inkId(setId, pid) : null;
  const [st, setSt] = useState<{ id: string | null; s: Stroke[]; arch: number[] }>({ id: null, s: [], arch: [] });
  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadInk(uid, id).then(
      (d) => alive && setSt({ id, s: d.s, arch: d.arch }),
      () => {
        // 読めなければ印を出さないだけ（切り替えて開けば、そちらで知らせる）
      },
    );
    return () => {
      alive = false;
    };
  }, [uid, id]);
  const cur = id && st.id === id ? st : null;
  return {
    hasInk: !!cur?.s.length,
    arch: cur?.arch ?? [],
    archive: (n: number) => {
      if (!id || !cur?.s.length) return;
      if (!inkFits(cur.s)) return; // 保存先に入りきらない（この端末だけにある）書き込みは、しまわずに残す
      setSt({ id, s: [], arch: [...new Set([...cur.arch, n])].sort((a, b) => a - b) });
      archiveInk(uid, id, n, cur.s).catch((e: unknown) => console.error(e));
    },
  };
}

/** 問題文の欄。この上に書き込みを重ねる */
export function InkArea({ ink, children }: { ink: InkCtl; children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { attach } = ink;
  useEffect(() => {
    if (!wrap.current || !canvas.current) return;
    return attach(wrap.current, canvas.current);
  }, [attach]);
  const write = ink.mode === 'write' && ink.viewN == null;
  return (
    <div ref={wrap} className={'ks-inkwrap' + (write ? ' write' : '') + (write && ink.fingerScroll ? ' fscroll' : '')}>
      {children}
      <canvas ref={canvas} className="ks-ink" aria-hidden="true" />
    </div>
  );
}

/** 書き込みの道具（タイマーの帯の中、問題タブのときだけ）。turn は、しまった番号 → 画面に出す回数 */
export function InkTools({ ink, turn = (n) => n }: { ink: InkCtl; turn?: (n: number) => number }) {
  const [arm, setArm] = useState(false);
  useEffect(() => {
    if (!arm) return;
    const t = setTimeout(() => setArm(false), 3000);
    return () => clearTimeout(t);
  }, [arm]);
  if (ink.viewN != null)
    return (
      <div className="row ks-inkbar ks-archbar" role="status">
        <span>{turn(ink.viewN)}回目の書き込みを表示中（読むだけ）</span>
        <span className="spacer" />
        <button type="button" className="btn small" onClick={() => ink.view(null)}>
          今の書き込みに戻る
        </button>
      </div>
    );
  return (
    <div className="row inkbar ks-inkbar" role="toolbar" aria-label="書き込みの道具">
      <div className="seg fit" role="group" aria-label="モード">
        <button type="button" aria-pressed={ink.mode === 'read'} onClick={() => ink.setMode('read')} title="書き込まない。ペンでも指でもスクロール">
          読む
        </button>
        <button type="button" aria-pressed={ink.mode === 'write'} onClick={() => ink.setMode('write')} title={ink.pencil && !ink.finger ? 'ペンとマウスで書く。指はスクロール' : '指・マウスでも書く'}>
          書く
        </button>
      </div>
      {ink.pencil && ink.mode === 'write' && (
        <button
          type="button"
          className="btn small"
          aria-pressed={ink.finger}
          onClick={() => ink.setFinger(!ink.finger)}
          title="ペン（Apple Pencil など）を使う端末では、指はスクロールになる。押しておくと指でも書ける"
        >
          指でも書く
        </button>
      )}
      <div className="pens" role="group" aria-label="ペン">
        {TOOLS.map((t) => (
          <button
            key={t}
            type="button"
            className={'sw ' + t}
            aria-pressed={ink.tool === t}
            aria-label={PEN_NAME[t]}
            title={PEN_NAME[t]}
            onClick={() => ink.setTool(t)}
          >
            <i />
          </button>
        ))}
      </div>
      <button
        type="button"
        className={'btn small danger' + (arm ? ' armed' : '')}
        disabled={!ink.hasInk}
        onClick={() => {
          if (!arm) return setArm(true);
          setArm(false);
          ink.clearAll();
        }}
      >
        {arm ? '本当に消す' : '全部消す'}
      </button>
      <button type="button" className="btn small" disabled={!ink.canUndo} onClick={ink.undo} title="一つ前に戻る（Ctrl+Z）" aria-label="一つ前に戻る">
        ↶
      </button>
      <button type="button" className="btn small" disabled={!ink.canRedo} onClick={ink.redo} title="一つ先に進む（Ctrl+Shift+Z）" aria-label="一つ先に進む">
        ↷
      </button>
      {ink.status && (
        <span className="small muted ks-inkst" aria-live="polite">
          {ink.status}
        </span>
      )}
    </div>
  );
}
