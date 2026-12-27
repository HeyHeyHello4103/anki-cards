import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { imageUrl } from './data';
import { isBooklet, type Fig, type Pane } from './format';
import { measurePage } from './pageFit';
import { openZoom } from '../lib/zoom';

/**
 * 問題の図を、動かせる小窓に出す（本人の希望・2026-12-09「原子量だけじゃなくて図も動かしてほしい」）。
 * 共通テスト過去問演習のサイトの「資料」の小窓と同じ動き：上の帯をつかんで動かし、右下の角で幅を変える（高さは図に合わせる）。
 * 小窓は画面に止まっているので、問題文を下まで読んでいても図が見える。
 * ボタンはタイマーの帯（原子量・数表の隣）。図のない問題には出さない。
 * 出す・出さないと、小窓の位置と幅はこの端末だけに覚える（localStorage の ks:fg、ks:fgg＝{ x, y：画面の幅・高さに対する左上の割合, w：幅 px }）。
 */

const LS = { on: 'ks:fg', geo: 'ks:fgg' } as const;
const MINW = 180;

/** page は、冊子のページの画像（スキャンの傾きを直して出す。src/kakoset/pageFit.ts） */
export type FigItem = { svg: string | null; path: string | null; alt: string; page?: true };

/** 問題タブの図を、出てくる順に1枚ずつ（問題の画面の図と同じ順） */
export function figItems(q: Pane[]): FigItem[] {
  const out: FigItem[] = [];
  for (const p of q)
    for (const b of p.blocks) {
      if (!('fig' in b)) continue;
      const f: Fig = b.fig;
      if (f.svg) out.push({ svg: f.svg, path: null, alt: f.alt });
      for (const path of f.images) out.push({ svg: null, path, alt: f.alt, ...(isBooklet(p) && { page: true as const }) });
    }
  return out;
}

type Geo = { x: number; y: number; w: number };
const isGeo = (g: unknown): g is Geo =>
  !!g && typeof g === 'object' && [(g as Geo).x, (g as Geo).y, (g as Geo).w].every((v) => typeof v === 'number' && isFinite(v));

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

/** スキャンの傾きを戻す角度（測れなければ 0） */
const rotOf = (src: string) =>
  measurePage(src).then(
    (p) => p.rot,
    () => 0,
  );

function FigImg({ uid, it, onZoom }: { uid: string; it: FigItem; onZoom: () => void }) {
  const [src, setSrc] = useState(it.svg ?? '');
  const [failed, setFailed] = useState(false);
  const [rot, setRot] = useState(0);
  useEffect(() => {
    setFailed(false);
    setRot(0);
    if (it.svg || !it.path) {
      setSrc(it.svg ?? '');
      return;
    }
    setSrc('');
    let alive = true;
    imageUrl(uid, it.path)
      .then(async (u) => ({ u, r: it.page ? await rotOf(u) : 0 }))
      .then(
        ({ u, r }) => {
          if (!alive) return;
          setRot(r);
          setSrc(u);
        },
        () => alive && setFailed(true),
      );
    return () => {
      alive = false;
    };
  }, [uid, it.svg, it.path]); // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return <p className="small muted">（{it.alt}を読み込めませんでした）</p>;
  return src ? (
    <img className="ks-fw-img zm-able" style={rot ? { transform: `rotate(${rot}deg)` } : undefined} src={src} alt={it.alt} draggable={false} onClick={onZoom} title="押すと拡大して見られます" />
  ) : (
    <div className="ks-fw-wait" aria-label="図を読み込み中" />
  );
}

/** 小窓の図を全部、拡大の画面（src/lib/zoom.ts）で開く。読み込めない図は飛ばす */
async function zoomItems(uid: string, items: FigItem[], sel: number) {
  const urls = await Promise.all(items.map((it) => (it.svg ? Promise.resolve(it.svg) : it.path ? imageUrl(uid, it.path).catch(() => '') : Promise.resolve(''))));
  const rots = await Promise.all(items.map((it, i) => (it.page && urls[i] ? rotOf(urls[i]) : 0)));
  const list = items.map((it, i) => ({ src: urls[i], alt: it.alt, rot: rots[i], i })).filter((x) => x.src);
  const at = Math.max(0, list.findIndex((x) => x.i === sel));
  openZoom(list, at);
}

/** ボタン（タイマーの帯の中）と小窓 */
/** onGo が null なら「元の場所へ」を出さない（冊子を出しているとき。図は冊子のページの中にあるので） */
export function useFigWin(uid: string, pid: string, items: FigItem[], onGo: ((i: number) => void) | null): { button: ReactNode; win: ReactNode } {
  const [on, setOnS] = useState(() => lsGet(LS.on, (v): v is boolean => typeof v === 'boolean', false));
  const [sel, setSel] = useState(0);
  useEffect(() => setSel(0), [pid]);
  const setOn = (v: boolean) => {
    setOnS(v);
    lsSet(LS.on, v);
  };
  if (!items.length) return { button: null, win: null };
  const cur = Math.min(sel, items.length - 1);
  return {
    button: (
      <button
        type="button"
        className="btn small ks-refbtn"
        aria-pressed={on}
        aria-controls="ks-figwin"
        title="問題の図を、動かせる小窓に出す"
        onClick={() => setOn(!on)}
      >
        図{items.length > 1 ? `（${items.length}）` : ''}
      </button>
    ),
    win: on ? (
      <FigWin uid={uid} items={items} sel={cur} onSel={setSel} onClose={() => setOn(false)} onGo={onGo && (() => onGo(cur))} />
    ) : null,
  };
}

function FigWin({
  uid,
  items,
  sel,
  onSel,
  onClose,
  onGo,
}: {
  uid: string;
  items: FigItem[];
  sel: number;
  onSel: (i: number) => void;
  onClose: () => void;
  onGo: (() => void) | null;
}) {
  const win = useRef<HTMLDivElement>(null);
  const geo = useRef<Geo | null>(lsGet<Geo | null>(LS.geo, (v): v is Geo | null => v === null || isGeo(v), null));
  const noClick = useRef(false);

  /** 小窓の位置と幅を画面の中におさめる */
  const place = () => {
    const w = win.current;
    if (!w) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const g = geo.current;
    const W = Math.max(Math.min(MINW, vw - 16), Math.min(g ? g.w : Math.min(360, vw * 0.88), vw - 16));
    w.style.width = Math.round(W) + 'px';
    const H = w.offsetHeight;
    let x = g ? g.x * vw : vw - W - 12;
    let y = g ? g.y * vh : vh - H - 12;
    x = Math.max(4, Math.min(x, vw - W - 4));
    y = Math.max(4, Math.min(y, vh - H - 4));
    w.style.left = Math.round(x) + 'px';
    w.style.top = Math.round(y) + 'px';
  };
  const save = () => {
    const w = win.current;
    if (!w) return;
    const r = w.getBoundingClientRect();
    geo.current = {
      x: Math.round((r.left / window.innerWidth) * 1e4) / 1e4,
      y: Math.round((r.top / window.innerHeight) * 1e4) / 1e4,
      w: Math.round(r.width),
    };
    lsSet(LS.geo, geo.current);
  };

  useLayoutEffect(place);
  useEffect(() => {
    const w = win.current;
    if (!w) return;
    const ro = new ResizeObserver(() => place()); // 図が読み込まれて高さが変わったら、画面からはみ出さないように
    ro.observe(w);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** つかんで動かす（6px 動いてからつかむので、軽いタップは中のボタンに届く） */
  const dragger = (onMove: (r: DOMRect, dx: number, dy: number) => void) => (e: RPointerEvent<HTMLElement>) => {
    if (e.button > 0 || (e.target as HTMLElement).closest('.fw-b')) return;
    const el = e.currentTarget;
    const w = win.current;
    if (!w) return;
    if (e.pointerType !== 'mouse') e.preventDefault();
    const s = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, r: w.getBoundingClientRect() };
    const mv = (ev: PointerEvent) => {
      if (ev.pointerId !== s.id) return;
      const dx = ev.clientX - s.x;
      const dy = ev.clientY - s.y;
      if (!s.moved && Math.abs(dx) + Math.abs(dy) > 6) {
        s.moved = true;
        try {
          el.setPointerCapture(s.id);
        } catch {
          // つかめなくても動かせる
        }
      }
      if (s.moved) {
        ev.preventDefault();
        onMove(s.r, dx, dy);
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== s.id) return;
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (s.moved) {
        noClick.current = true;
        setTimeout(() => (noClick.current = false), 0);
        save();
        place();
        save();
      }
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const moveTo = (r: DOMRect, dx: number, dy: number) => {
    const w = win.current;
    if (!w) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    w.style.left = Math.round(Math.max(4, Math.min(r.left + dx, vw - r.width - 4))) + 'px';
    w.style.top = Math.round(Math.max(4, Math.min(r.top + dy, vh - r.height - 4))) + 'px';
  };
  const resize = (r: DOMRect, dx: number) => {
    const w = win.current;
    if (!w) return;
    w.style.width = Math.round(Math.max(MINW, Math.min(r.width + dx, window.innerWidth - r.left - 4))) + 'px';
  };

  return (
    <div className="fw ks-figwin" id="ks-figwin" ref={win} role="dialog" aria-label="問題の図">
      <div
        className="fw-head"
        onPointerDown={dragger(moveTo)}
        onClickCapture={(e) => {
          if (noClick.current) {
            e.stopPropagation();
            e.preventDefault();
            noClick.current = false;
          }
        }}
        title="ここをつかんで動かせます"
      >
        <span className="fw-grip" aria-hidden="true" />
        <div className="fw-tabs">
          {items.length > 1 ? (
            items.map((_, i) => (
              <button key={i} type="button" className="fw-t" aria-pressed={i === sel} onClick={() => onSel(i)}>
                図{i + 1}
              </button>
            ))
          ) : (
            <span className="fw-ttl">図</span>
          )}
        </div>
        <button type="button" className="fw-b" onClick={() => void zoomItems(uid, items, sel)} title="図を画面いっぱいに出して拡大する">
          拡大
        </button>
        {onGo && (
          <button type="button" className="fw-b" onClick={onGo} title="問題文の中の、この図の場所へ">
            元の場所へ
          </button>
        )}
        <button type="button" className="fw-b fw-x" onClick={onClose} aria-label="小窓を閉じる" title="小窓を閉じる">
          ×
        </button>
      </div>
      <div className="fw-body ks-fw-body">
        <FigImg uid={uid} it={items[sel]} onZoom={() => void zoomItems(uid, items, sel)} />
      </div>
      <div className="fw-rs" onPointerDown={dragger((r, dx) => resize(r, dx))} aria-hidden="true" title="幅を変える" />
    </div>
  );
}
