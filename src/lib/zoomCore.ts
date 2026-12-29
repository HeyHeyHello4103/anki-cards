/**
 * 図を画面いっぱいに出して、見たいところを拡大する（本人の希望・2026-12-12「切り出した図で、その一部だけ拡大とかできるようにできる？」）。
 * 勉強ホームと共通テスト過去問演習で同じファイル（一字一句同じ。2026-12-29 コードの共通化）。React を使わない作り。
 *   勉強ホーム（anki-cards）       … src/lib/zoomCore.ts（src/lib/zoom.ts から。過去問セットの問題の画面と受験の羅針盤のページ）
 *   共通テスト過去問演習（kyotsu-kakomon） … src/zoom-core.ts（src/zoom.js から。地理の資料の小窓）
 * 片方を変えたら、もう片方にもそのまま写し、両方の tests/shared-copies の zoomCoreSha256 を直す。
 * 見た目（.zm）は、勉強ホームは src/lib/zoom.css、過去問演習は src/app.css の「図の拡大」（同じ値）。
 *
 * - スマホ：2本指で広げる・つまむ（指の間を中心に）、1本指で動かす、2回たたくと拡大／元に戻す。
 * - PC：ホイール（トラックパッドの2本指でつまむのも）でカーソルを中心に拡大、ドラッグで動かす、ダブルクリックで拡大／元に戻す。
 * - 下の帯の「−」「＋」と「元に戻す」、図が何枚かあれば「‹」「›」（← → キー）。Esc か「閉じる」、図の外を1回たたくと閉じる。
 * - 大きさは図の幅・高さを実際に変えて出す（SVG の図は拡大してもぼやけない）。
 */

/** rot：スキャンの傾きを戻す角度（度。右回りが正。図の真ん中が中心） */
export type ZoomItem = { src: string; alt: string; rot?: number };

export const MAX_SCALE = 10;
const DOUBLE_SCALE = 2.5;
const PAD = 16;

/** 拡大の倍率を 1〜MAX_SCALE におさめる */
export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(1, s));

/**
 * 図の左上の位置を、図が台の外へ逃げないようにおさめる。
 * 図が台より小さい向きは真ん中に、大きい向きは端が台の内側に入らないようにする。
 */
export function clampPos(pos: number, size: number, stage: number): number {
  if (size <= stage) return (stage - size) / 2;
  return Math.min(0, Math.max(stage - size, pos));
}

/** (cx, cy) を動かさずに倍率を s0 → s1 にしたときの、図の左上の新しい位置 */
export function zoomAt(tx: number, ty: number, s0: number, s1: number, cx: number, cy: number): [number, number] {
  const k = s1 / s0;
  return [cx - (cx - tx) * k, cy - (cy - ty) * k];
}

/** 台（幅 sw・高さ sh）に、縦横比 ratio（高さ÷幅）の図を余白 PAD でおさめたときの幅 */
export function fitWidth(sw: number, sh: number, ratio: number): number {
  const w = Math.max(1, sw - PAD * 2);
  const h = Math.max(1, sh - PAD * 2);
  return Math.max(1, Math.min(w, h / ratio));
}

let current: { close: () => void } | null = null;

export function openZoom(items: ZoomItem[], start = 0) {
  const list = items.filter((it) => it.src);
  if (!list.length || typeof document === 'undefined') return;
  current?.close();
  let idx = Math.min(Math.max(0, start), list.length - 1);

  const back = document.activeElement as HTMLElement | null;
  const root = document.documentElement;
  const oldOverflow = root.style.overflow;
  root.style.overflow = 'hidden';

  const el = (tag: string, cls: string, attrs: Record<string, string> = {}, text = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text) e.textContent = text;
    return e;
  };
  const btn = (cls: string, label: string, text: string) => el('button', 'zm-b ' + cls, { type: 'button', 'aria-label': label, title: label }, text) as HTMLButtonElement;

  const box = el('div', 'zm', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '図の拡大' });
  const top = el('div', 'zm-bar zm-top');
  const count = el('span', 'zm-count', { 'aria-live': 'polite' });
  const close = btn('zm-x', '閉じる（Esc）', '閉じる');
  top.append(count, close);
  const stage = el('div', 'zm-stage');
  const img = el('img', 'zm-img', { draggable: 'false' }) as HTMLImageElement;
  stage.append(img);
  const bottom = el('div', 'zm-bar zm-bottom');
  const prev = btn('zm-nav', '前の図（←）', '‹');
  const out = btn('zm-pm', '縮小（−）', '−');
  const pct = el('span', 'zm-pct', { 'aria-live': 'polite' });
  const inn = btn('zm-pm', '拡大（＋）', '＋');
  const reset = btn('zm-reset', '元に戻す（0）', '元に戻す');
  const next = btn('zm-nav', '次の図（→）', '›');
  bottom.append(prev, out, pct, inn, reset, next);
  const hint = el('p', 'zm-hint', {}, matchMedia('(pointer: coarse)').matches ? '2本指で広げて拡大・2回たたくと拡大' : 'ホイールで拡大・ドラッグで移動・ダブルクリックで拡大');
  box.append(top, stage, bottom, hint);
  document.body.append(box);
  if (list.length < 2) {
    prev.hidden = true;
    next.hidden = true;
  }

  // 倍率 s（台におさめた大きさが 1）と、図の左上の位置（台の左上から）
  let s = 1;
  let tx = 0;
  let ty = 0;
  let ratio = 0.75;
  let baseW = 1;
  const stageSize = () => [stage.clientWidth, stage.clientHeight] as const;

  const render = () => {
    const [sw, sh] = stageSize();
    const w = baseW * s;
    const h = w * ratio;
    tx = clampPos(tx, w, sw);
    ty = clampPos(ty, h, sh);
    img.style.width = w + 'px';
    img.style.height = h + 'px';
    const rot = list[idx].rot;
    img.style.transform = `translate(${tx}px, ${ty}px)` + (rot ? ` translate(50%, 50%) rotate(${rot}deg) translate(-50%, -50%)` : '');
    pct.textContent = Math.round(s * 100) + '%';
    out.disabled = s <= 1.001;
    inn.disabled = s >= MAX_SCALE - 0.001;
    reset.disabled = s <= 1.001;
    box.classList.toggle('zm-zoomed', s > 1.001);
  };
  const fit = () => {
    const [sw, sh] = stageSize();
    baseW = fitWidth(sw, sh, ratio);
  };
  const setScale = (s1: number, cx?: number, cy?: number) => {
    const [sw, sh] = stageSize();
    const n = clampScale(s1);
    [tx, ty] = zoomAt(tx, ty, s, n, cx ?? sw / 2, cy ?? sh / 2);
    s = n;
    render();
  };
  const show = (i: number) => {
    idx = (i + list.length) % list.length;
    const it = list[idx];
    count.textContent = list.length > 1 ? `図 ${idx + 1} / ${list.length}` : '';
    img.alt = it.alt;
    s = 1;
    img.style.visibility = 'hidden';
    const done = () => {
      // 縦横比：幅を決めて出したときの高さから（大きさの書いていない SVG も viewBox の比になる）。取れなければ画像の元の大きさから
      img.style.transform = 'none';
      img.style.width = '1000px';
      img.style.height = 'auto';
      const r = img.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) ratio = r.height / r.width;
      else if (img.naturalWidth > 0 && img.naturalHeight > 0) ratio = img.naturalHeight / img.naturalWidth;
      else ratio = 0.75;
      fit();
      render();
      img.style.visibility = '';
    };
    img.onload = done;
    img.onerror = done;
    img.src = it.src;
    if (img.complete && img.naturalWidth > 0) done();
  };

  // 指・マウス
  const pts = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; s: number; mx: number; my: number } | null = null;
  let moved = false;
  let downAt = 0;
  let lastTap = { t: 0, x: 0, y: 0 };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const two = () => {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const onImg = (x: number, y: number) => {
    const w = baseW * s;
    return x >= tx && x <= tx + w && y >= ty && y <= ty + w * ratio;
  };

  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // つかめなくても動かせる
    }
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) {
      moved = false;
      downAt = Date.now();
    }
    if (pts.size === 2) {
      const t = two();
      pinch = { d: t.d, s, mx: t.mx, my: t.my };
      moved = true;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const q = local(e);
    if (pts.size === 1) {
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      tx += dx;
      ty += dy;
      pts.set(e.pointerId, q);
      render();
    } else if (pts.size === 2 && pinch) {
      pts.set(e.pointerId, q);
      const t = two();
      // 指の間の点を動かさずに拡大し、指の間の点が動いた分だけ図も動かす
      const n = clampScale(pinch.s * (t.d / pinch.d));
      [tx, ty] = zoomAt(tx, ty, s, n, pinch.mx, pinch.my);
      tx += t.mx - pinch.mx;
      ty += t.my - pinch.my;
      s = n;
      pinch = { ...pinch, mx: t.mx, my: t.my };
      render();
    }
  });
  const up = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size > 0 || moved || e.type === 'pointercancel' || Date.now() - downAt > 500) return;
    // たたいた（動かしていない）
    const now = Date.now();
    if (now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
      lastTap = { t: 0, x: 0, y: 0 };
      if (s > 1.001) {
        s = 1;
        render();
      } else setScale(DOUBLE_SCALE, p.x, p.y);
      return;
    }
    lastTap = { t: now, x: p.x, y: p.y };
    if (!onImg(p.x, p.y)) {
      // 図の外を1回たたいたら閉じる（2回目のたたきと区別するため少し待つ）
      const at = lastTap.t;
      setTimeout(() => {
        if (lastTap.t === at) shut();
      }, 330);
    }
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const q = local(e);
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      setScale(s * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.002)), q.x, q.y);
    },
    { passive: false },
  );
  // Safari のトラックパッドのつまむ動き（gesture）は、ページごと拡大されないよう止める
  const stopGesture = (e: Event) => e.preventDefault();
  stage.addEventListener('gesturestart', stopGesture);
  stage.addEventListener('gesturechange', stopGesture);

  inn.addEventListener('click', () => setScale(s * 1.5));
  out.addEventListener('click', () => setScale(s / 1.5));
  reset.addEventListener('click', () => {
    s = 1;
    render();
  });
  prev.addEventListener('click', () => show(idx - 1));
  next.addEventListener('click', () => show(idx + 1));
  close.addEventListener('click', () => shut());

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') shut();
    else if (e.key === '+' || e.key === '=' || e.key === ';') setScale(s * 1.5);
    else if (e.key === '-' || e.key === '_') setScale(s / 1.5);
    else if (e.key === '0') {
      s = 1;
      render();
    } else if (e.key === 'ArrowLeft' && list.length > 1) show(idx - 1);
    else if (e.key === 'ArrowRight' && list.length > 1) show(idx + 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onResize = () => {
    fit();
    render();
  };
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);

  function shut() {
    if (!box.isConnected) return;
    box.remove();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    root.style.overflow = oldOverflow;
    if (current === handle) current = null;
    back?.focus?.({ preventScroll: true });
  }
  const handle = { close: shut };
  current = handle;
  show(idx);
  close.focus({ preventScroll: true });
}

/** いま画面に出ている（隠れていない・読み込み済みの）図を、ページの上から順に */
export function visibleImages(selector: string, scope: ParentNode = document): HTMLImageElement[] {
  return [...scope.querySelectorAll<HTMLImageElement>(selector)].filter((im) => !!im.currentSrc && im.getClientRects().length > 0);
}

/** 押した図から、同じ種類の図を全部並べて開く（data-rot のある図は、その角度だけ回して出す） */
export function openZoomFrom(img: HTMLImageElement, selector: string) {
  const imgs = visibleImages(selector);
  const list = imgs.includes(img) ? imgs : [img];
  openZoom(
    list.map((im) => ({ src: im.currentSrc || im.src, alt: im.alt, rot: Number(im.dataset.rot) || 0 })),
    list.indexOf(img),
  );
}

/** ページの画像（幅 nw・高さ nh の画素）から、範囲 r（[左, 上, 右, 下] の割合）を切り出すときの [x, y, 幅, 高さ]（画素・整数、画像の中におさめる）。過去問演習の資料の小窓で使う */
export function cropBox(r: readonly number[], nw: number, nh: number): [number, number, number, number] {
  const x0 = Math.max(0, Math.min(nw - 1, Math.floor(r[0] * nw)));
  const y0 = Math.max(0, Math.min(nh - 1, Math.floor(r[1] * nh)));
  const x1 = Math.max(x0 + 1, Math.min(nw, Math.ceil(r[2] * nw)));
  const y1 = Math.max(y0 + 1, Math.min(nh, Math.ceil(r[3] * nh)));
  return [x0, y0, x1 - x0, y1 - y0];
}
