import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchPlain, loadEntry } from './data';
import { isBooklet, panesOf } from './format';
import type { Item } from './logic';
import { ODD, oddPages, takeTurns, type Checked, type Odd } from './oddPages';
import { checkPage, fitPages, loadImg, pixelsOf, type PageFit } from './pageFit';
import { errText } from '../lib/errText';

/**
 * 問題用紙の点検（#/sets/check。管理者だけ。入口は置かない）。
 * 冊子のページは暗号化してあり、直し方（src/kakoset/pageFit.ts）が合っているかはサイトの外では見られない。
 * そこで、全大学・全年度のページをこの端末で順に開いて測り、おかしいかもしれないページだけを一覧にする
 * （本人の希望・2026-12-24「ぜんぶちぇっくしてへんなやつすべてなおして」）。
 * 結果（全ページの数と、一覧のページの縮小画像）は1つのファイルに保存して、直す人（Claude のスレッドなど）に渡す。
 * 途中までの結果はこの端末に覚え（localStorage の ks:pagecheck）、開き直しても続きからできる。
 */

const LS = 'ks:pagecheck';
/** 測り方を変えたら上げる（前の結果を使わない） */
const VER = 1;
/** 同時に開く問題の数 */
const LANES = 3;
/**
 * 保存するファイルに入れる縮小画像の幅と、その合計の大きさ（文字数）。チャットに付けられるのは 30MB までなので、全体で 10MB くらいにおさめる
 * （本人の指摘・2026-12-24「30mb超えてるから送れんのだけど」）。入りきらないページも、測った数は全部入る
 */
const SHOT_W = 300;
const SHOT_ALL = 8e6;
/** おかしくないページも、見比べるために、この枚数に1枚入れる */
const SAMPLE = 200;

/** 問題の id → そのページ（冊子のない問題は空） */
type Results = Record<string, Checked[]>;

function loadSaved(): Results {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? 'null') as { v: number; r: Results } | null;
    return v?.v === VER ? v.r : {};
  } catch {
    return {};
  }
}
function save(r: Results) {
  try {
    localStorage.setItem(LS, JSON.stringify({ v: VER, r }));
  } catch {
    // 覚えておけなくても、この画面のあいだは続けられる
  }
}

async function pagesOf(uid: string, it: Item): Promise<string[]> {
  return panesOf(await loadEntry(uid, it))
    .q.filter(isBooklet)
    .flatMap((p) => p.blocks.flatMap((b) => ('fig' in b ? b.fig.images : [])));
}

/** ページの画像を開いて使い、すぐ片付ける（全部で 500MB くらいあるので、imageUrl のようにはためない） */
async function withImg<T>(uid: string, path: string, use: (img: HTMLImageElement) => T): Promise<T> {
  const url = URL.createObjectURL(new Blob([await fetchPlain(uid, `rashinban/enc/${path}.bin`)]));
  try {
    return use(await loadImg(url));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 直したあとの形の縮小画像（JPEG の data: URL） */
function shot(img: HTMLImageElement, f: PageFit): string {
  const c = document.createElement('canvas');
  c.width = SHOT_W;
  c.height = Math.min(SHOT_W * 3, Math.round(SHOT_W * f.h));
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  const w = f.k * SHOT_W;
  ctx.translate(f.x * SHOT_W + w / 2, f.y * SHOT_W + (w * f.r) / 2);
  ctx.rotate((f.rot * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, (-w * f.r) / 2, w, w * f.r);
  return c.toDataURL('image/jpeg', 0.4);
}

type OddPage = { it: Item; i: number; odd: Odd[] };

export default function PageCheck({ uid, items }: { uid: string; items: Item[] }) {
  const res = useRef<Results>(loadSaved());
  const stop = useRef(true);
  const [on, setOn] = useState(false);
  const [note, setNote] = useState('');
  const [n, setN] = useState(() => Object.keys(res.current).length);
  // 数学には冊子のページがない
  const list = useMemo(() => items.filter((it) => it.s !== '数学'), [items]);
  const done = list.filter((it) => res.current[it.id]).length;

  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const run = async () => {
    stop.current = false;
    setOn(true);
    setNote('');
    // 画面が消えると止まるので、点検のあいだは消えないようにする（できない端末では、そのまま）
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    const todo = list.filter((it) => !res.current[it.id]);
    let bad = 0;
    const lane = async () => {
      for (let it = todo.shift(); it && !stop.current; it = todo.shift()) {
        try {
          const out: Checked[] = [];
          for (const path of await pagesOf(uid, it))
            out.push(
              await withImg(uid, path, (img) => {
                const c = checkPage(pixelsOf(img), img.naturalWidth, img.naturalHeight);
                return { size: c.size, note: { ...c.note, cut: c.note.cut.slice(0, 3) } };
              }).catch(() => null),
            );
          res.current[it.id] = out;
        } catch {
          bad++; // 問題が読めない（通信が切れたなど）。次に始めたときに、もう一度読む
        }
        const c = Object.keys(res.current).length;
        setN(c);
        if (c % 20 === 0) save(res.current);
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    save(res.current);
    await lock?.release().catch(() => undefined);
    stop.current = true;
    setOn(false);
    if (bad) setNote(`${bad}題を読み込めませんでした。もう一度「続きから」を押してください。`);
  };

  const odd = useMemo(() => {
    const out: OddPage[] = [];
    for (const it of list) oddPages(res.current[it.id] ?? []).forEach((o, i) => o.length && out.push({ it, i, odd: o }));
    return out;
  }, [list, n]);
  const total = useMemo(() => list.reduce((a, it) => a + (res.current[it.id]?.length ?? 0), 0), [list, n]);

  /** 結果を1つのファイルに保存する */
  const [saving, setSaving] = useState('');
  const exportAll = async () => {
    const plain = list.flatMap((it) => (res.current[it.id] ?? []).map((_, i) => ({ it, i }))).filter((_, k) => k % SAMPLE === 0);
    // わけ・大学・科目がかたよらないように、順番に1枚ずつ入れる
    const want = [...plain, ...takeTurns(odd, (o) => [o.odd[0], o.it.u, o.it.s].join())];
    const shots: Record<string, string> = {};
    let size = 0;
    for (const { it, i } of want) {
      if (size > SHOT_ALL) break;
      const name = `${it.id}#${i + 1}`;
      const f = fitPages((res.current[it.id] ?? []).map((p) => p && p.size))[i];
      if (!f || shots[name]) continue;
      setSaving(`${Math.floor((size / SHOT_ALL) * 100)}%`);
      try {
        shots[name] = await withImg(uid, (await pagesOf(uid, it))[i], (img) => shot(img, f));
      } catch (e) {
        shots[name] = errText(e);
      }
      size += shots[name].length;
    }
    const body = JSON.stringify({ v: VER, ua: navigator.userAgent, results: res.current, odd: odd.map((o) => [`${o.it.id}#${o.i + 1}`, ...o.odd]), shots });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain' }));
    a.download = 'mondai-yoshi-tenken.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    setSaving('');
  };

  const kinds = (Object.keys(ODD) as Odd[]).map((k) => ({ k, pages: odd.filter((o) => o.odd.includes(k)) })).filter((x) => x.pages.length);
  return (
    <div className="stack">
      <a className="btn small ks-back" href="#/sets">
        ← 一覧
      </a>
      <h1 className="ks-h1">問題用紙の点検</h1>
      <p className="muted">
        冊子のページを全部この端末で開いて、傾き・余白・字の大きさを測ります。通信量は全部で約500MBなので、Wi-Fiで、この画面を開いたままにしてください。途中でやめても、続きからできます。
      </p>
      <p role="status">
        {done} / {list.length}題（{total}ページ）{done === list.length && 'を全部点検しました'}
      </p>
      <progress value={done} max={list.length} style={{ width: '100%' }} />
      <div className="row">
        {on ? (
          <button type="button" className="btn" onClick={() => (stop.current = true)}>
            止める
          </button>
        ) : (
          done < list.length && (
            <button type="button" className="btn primary" onClick={() => void run()}>
              {done ? '続きから' : '点検を始める'}
            </button>
          )
        )}
        {!on && done > 0 && (
          <button type="button" className={'btn' + (done === list.length ? ' primary' : '')} disabled={!!saving} onClick={() => void exportAll()}>
            {saving ? `保存の準備中（${saving}）` : '結果を保存'}
          </button>
        )}
      </div>
      {!on && done > 0 && <p className="small muted">保存するファイルは10MBくらいです。点検の結果はこの端末に残っているので、何度でも保存し直せます。</p>}
      {note && <div className="notice error">{note}</div>}
      {kinds.map(({ k, pages }) => (
        <details key={k}>
          <summary>
            {ODD[k]}（{pages.length}ページ）
          </summary>
          <p className="small">{pages.map((o) => `${o.it.u} ${o.it.y} ${o.it.s} ${o.it.lab} の${o.i + 1}枚目`).join('、')}</p>
        </details>
      ))}
    </div>
  );
}
