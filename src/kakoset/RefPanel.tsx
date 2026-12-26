import { useEffect, useState, type ReactNode } from 'react';
import { CHEM_CONSTS, type ConstGroup } from './consts';
import { SUHYO_KEYS, SUHYO_NAME, SUHYO_SHORT, suhyoTables, type SuhyoKey } from './suhyo';
import { inline } from './format';
import type { Item } from './logic';

/**
 * 問題を解く画面で、タイマーの帯の下に出す表（共通テスト過去問演習のサイトの「原子量」「数表」と同じ考え。本人の希望・2026-12-08）。
 * - 化学：その大問で「必要があれば以下の値を用いよ」と与えられた原子量・定数（src/kakoset/consts.ts。いまは東大化学）
 * - 数学：三角比の表・常用対数表・正規分布表・平方根の表（src/kakoset/suhyo.ts）
 * 帯は画面の上についてくるので、問題文を下まで読んでいても値が見える。
 * 表示のオン・オフ・選んだ表・大きさは、この端末だけに覚える（localStorage の ks:aw・ks:nt・ks:ntk・ks:ntz。記録の保存先は変えない）。
 */

const LS = { aw: 'ks:aw', nt: 'ks:nt', ntk: 'ks:ntk', ntz: 'ks:ntz' } as const;
type Size = 's' | 'm' | 'l';
const SIZE_VH: Record<Size, number> = { s: 26, m: 40, l: 62 };
const SIZES: { k: Size; label: string }[] = [
  { k: 's', label: '小' },
  { k: 'm', label: '中' },
  { k: 'l', label: '大' },
];

function useLocal<T>(key: string, init: T, ok: (v: unknown) => v is T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const x = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
      return ok(x) ? x : init;
    } catch {
      return init;
    }
  });
  const set = (x: T) => {
    setV(x);
    try {
      localStorage.setItem(key, JSON.stringify(x));
    } catch {
      // 覚えておけなくても、この画面のあいだは動く
    }
  };
  return [v, set];
}
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
const isKey = (x: unknown): x is SuhyoKey => typeof x === 'string' && (SUHYO_KEYS as string[]).includes(x);
const isSize = (x: unknown): x is Size => x === 's' || x === 'm' || x === 'l';

/** その問題で出せる表の種類（無ければ null） */
export function refKind(it: Pick<Item, 'id' | 's'>): 'aw' | 'nt' | null {
  if (CHEM_CONSTS[it.id]?.length) return 'aw';
  if (it.s === '数学') return 'nt';
  return null;
}

/** ボタン（タイマーの帯の中）と、その下に出す表 */
export function useRefPanel(it: Pick<Item, 'id' | 's'>): { button: ReactNode; panel: ReactNode } {
  const kind = refKind(it);
  const [awOn, setAwOn] = useLocal<boolean>(LS.aw, false, isBool);
  const [ntOn, setNtOn] = useLocal<boolean>(LS.nt, false, isBool);
  const [ntk, setNtk] = useLocal<SuhyoKey>(LS.ntk, 'sankaku', isKey);
  const [ntz, setNtz] = useLocal<Size>(LS.ntz, 'm', isSize);
  if (kind === 'aw') {
    return {
      button: (
        <button
          type="button"
          className="btn small ks-refbtn"
          aria-pressed={awOn}
          aria-controls="ks-ref"
          title="この大問で与えられた原子量・定数を、この下に出す"
          onClick={() => setAwOn(!awOn)}
        >
          原子量
        </button>
      ),
      panel: awOn ? <ConstsView groups={CHEM_CONSTS[it.id]} /> : null,
    };
  }
  if (kind === 'nt') {
    return {
      button: (
        <button
          type="button"
          className="btn small ks-refbtn"
          aria-pressed={ntOn}
          aria-controls="ks-ref"
          title="三角比・常用対数・正規分布・平方根の表を、この下に出す"
          onClick={() => setNtOn(!ntOn)}
        >
          数表
        </button>
      ),
      panel: ntOn ? <SuhyoView k={ntk} onK={setNtk} size={ntz} onSize={setNtz} /> : null,
    };
  }
  return { button: null, panel: null };
}

function ConstsView({ groups }: { groups: ConstGroup[] }) {
  return (
    <div className="ks-ref ks-consts" id="ks-ref" role="region" aria-label="与えられた原子量・定数">
      {groups.map((g, i) => (
        <div key={i} className="ks-cg">
          {g.h && <span className="ks-cg-h">{g.h}</span>}
          {g.aw && g.aw.length > 0 && (
            <div className="ks-awwrap">
              <table className="ks-aw">
                <tbody>
                  <tr>
                    <th scope="row">元素</th>
                    {g.aw.map(([e]) => (
                      <td key={e}>{e}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">原子量</th>
                    {g.aw.map(([e, v]) => (
                      <td key={e}>{v}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {g.v?.map((line, j) => (
            <p key={j} className="ks-cv" dangerouslySetInnerHTML={{ __html: inline(line) }} />
          ))}
        </div>
      ))}
    </div>
  );
}

function SuhyoView({ k, onK, size, onSize }: { k: SuhyoKey; onK: (k: SuhyoKey) => void; size: Size; onSize: (s: Size) => void }) {
  // 値を押すと、その行と列の見出しに色をつける（読み違えを防ぐ。共通テスト過去問演習と同じ）
  const [hit, setHit] = useState<{ t: number; r: number; c: number } | null>(null);
  useEffect(() => setHit(null), [k]);
  const tables = suhyoTables(k);
  return (
    <div className="ks-ref ks-suhyo" id="ks-ref" role="region" aria-label={SUHYO_NAME[k]}>
      <div className="row ks-ntbar">
        <div className="seg ks-seg" role="group" aria-label="数表の種類">
          {SUHYO_KEYS.map((x) => (
            <button key={x} type="button" aria-pressed={x === k} title={SUHYO_NAME[x]} onClick={() => onK(x)}>
              {SUHYO_SHORT[x]}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <div className="seg ks-seg" role="group" aria-label="表の大きさ">
          {SIZES.map((s) => (
            <button key={s.k} type="button" aria-pressed={s.k === size} onClick={() => onSize(s.k)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="ks-ntwrap" style={{ maxHeight: SIZE_VH[size] + 'vh' }}>
        <p className="ks-ntttl">{SUHYO_NAME[k]}</p>
        {k === 'norm' && <p className="ks-ntnote">標準正規分布で、0 から z₀ までの面積（確率 P(0 ≦ Z ≦ z₀)）の値です。</p>}
        <div className="ks-ntblks">
          {tables.map((tb, ti) => (
            <table key={ti} className="ks-ntt">
              <thead>
                <tr>
                  {tb.head.map((h, ci) => (
                    <th key={ci} className={hit && hit.t === ti && ci > 0 && hit.c === ci ? 'on' : undefined}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tb.rows.map((row, ri) => {
                  const rowOn = !!hit && hit.t === ti && hit.r === ri;
                  return (
                    <tr key={ri} className={rowOn ? 'on' : undefined}>
                      <th scope="row">{row[0]}</th>
                      {row.slice(1).map((v, j) => (
                        <td
                          key={j}
                          className={rowOn && hit?.c === j + 1 ? 'on' : undefined}
                          onClick={() => setHit(rowOn && hit?.c === j + 1 ? null : { t: ti, r: ri, c: j + 1 })}
                        >
                          {v}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
        </div>
      </div>
    </div>
  );
}
