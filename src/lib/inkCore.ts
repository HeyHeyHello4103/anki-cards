/*
 * 手書きの書き込みの道具の決まり（勉強ホームの過去問セットと共通テスト過去問演習で同じファイル。一字一句同じ）。
 *   勉強ホーム（anki-cards）       … src/lib/inkCore.ts（src/kakoset/ink.ts・Ink.tsx から使う）
 *   共通テスト過去問演習（kyotsu-kakomon） … src/ink-core.ts（src/pen.js・src/ink-size.js・src/app.js から使う）
 * 前は両方のサイトに同じ決まりを写して持っていた（2026-12-29 コードの共通化）。片方を変えたら、もう片方にもそのまま写し、
 * 両方の tests/shared-copies の inkCoreSha256 を直す。
 *
 * ここは保存にも記録の形にも触らない。線の覚え方（過去問演習はページの上の位置、過去問セットは段落に結びつけた位置）・線の太さ・
 * 消しゴム・保存先に送れる大きさの測り方は、2つのサイトで保存の形や紙が違うので、それぞれのサイトに置く。
 */

/** ペンの色：k 黒・r 赤・b 青・y 蛍光ペン。e は消しゴム */
export type Pen = 'k' | 'r' | 'b' | 'y';
export type Tool = Pen | 'e';
export const PENS: Pen[] = ['k', 'r', 'b', 'y'];
export const PEN_COLOR: Record<Pen, string> = { k: '#1D2024', r: '#C8352B', b: '#2A56A6', y: 'rgba(255,212,0,0.45)' };
export const PEN_NAME: Record<Tool, string> = { k: '黒のペン', r: '赤のペン', b: '青のペン', y: '蛍光ペン', e: '消しゴム' };

/**
 * 「読む」は何でも書かない（ペンでも指でもスクロール。本人の希望・2026-12-26「読むのときはアップルペンシル、指によらず読むになるようにして」。
 * 人によっては Apple Pencil だけで指が反応しないため。それまでは「読む」でもペンだけは書けた）。
 * 「書く」は指・マウスでも書ける（ただし fingerScrolls のあいだ、指はスクロール）
 */
export type Mode = 'read' | 'write';

/**
 * この端末でペン（Apple Pencil など）を使ったことがあるか・「指でも書く」を押してあるかを覚える localStorage の名前。
 * 2つのサイトは同じオリジンなので同じ名前を使う（どちらかでペンを使えば、もう片方でもはじめから指はスクロール）。人ごとの頭は付けない
 */
export const PENCIL_KEY = 'ks:pencil';
export const FINGER_KEY = 'ks:finger';

/**
 * 「書く」のとき、指をスクロールにするか（本人の希望・2026-12-24「アップルペンシルが有効な時は指はスクロールになるようにしたい」）。
 * pen：この端末でペンを使ったことがある。finger：「指でも書く」を押してある
 */
export const fingerScrolls = (mode: Mode, pen: boolean, finger: boolean): boolean => mode === 'write' && !!pen && !finger;

/** さわったもの（PointerEvent の pointerType）で線を書けるか。「読む」は何でも書かない */
export function canDraw(kind: string, mode: Mode, pen: boolean, finger: boolean): boolean {
  if (mode !== 'write') return false;
  return kind === 'pen' || !(kind === 'touch' && fingerScrolls(mode, pen, finger));
}

/*
 * ペンを離したのを取りこぼしたとき（ご友人の報告・2026-12-26「読むなのにスクロール出来なくなった」）。
 * ブラウザが「ペンを離した」の知らせ（pointerup・pointercancel）を落とすと、ペンで書いている途中のままになり、
 * 手のひらよけで指のスクロールを止め続けていた（開き直すまで直らない）。指が触れたときに、ペンがもう画面にないとわかれば途中の印を外す。
 */
export const PEN_STALE_MS = 1500;
/**
 * 指が触れたとき、ペンがまだ画面に触れているか。list：触れている点の一覧（TouchEvent.touches）。
 * touchType（iPad の Safari だけにある。ペンは "stylus"）がわかれば、一覧にペンがあるかで決める。
 * わからないブラウザでは、ペンの最後の動き（penAt）から PEN_STALE_MS のあいだだけ触れているとみなす。
 */
export function penStillDown(list: ArrayLike<object>, penAt: number, now: number): boolean {
  let known = false;
  for (const t of Array.from(list)) {
    const kind = (t as { touchType?: unknown }).touchType;
    if (kind === 'stylus') return true;
    if (typeof kind === 'string') known = true;
  }
  return !known && now - penAt < PEN_STALE_MS;
}

/** 線を引くのに使う canvas の働き（テストでは偽物を渡せるように、使うものだけ） */
export type PathCtx = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'quadraticCurveTo'>;
/**
 * 1本の線の道筋を作る（引くのは呼んだほう：色・太さを決めて stroke）。p は [x, y, x, y, …]、dy は y に足すずれ。
 * 点と点の真ん中を通る2次曲線でなめらかにつなぐ。1点だけの線は、ごく短い線にして点として出す
 */
export function strokePath(ctx: PathCtx, p: number[], dy = 0): void {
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

/** 文字列の UTF-8 のバイト数（保存先に送れる大きさを測るのに使う） */
export function utf8Len(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) < 0xe000) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}
