import { choiceButton, type ChoiceItem } from './cardLimits';

/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）の絞り込みの行：形式・区分・重要度・定着度（docs/DESIGN.md「暗記カードのページ」）。
 * 本人の希望・2026-12-29「何かを他のにはあるけどこれはないみたいなやつは…「標準」と「穴埋め」にしといて穴埋めないやつなら「標準」だけ出す」
 * 「関数一個定義しといて統一する形にしたい」。
 *
 * どのデッキでも4つの行を同じ順・同じ形で出す。そのデッキにないものは、選べるものが1つだけの行になる（形式は「標準」、ほかは「すべて」）。
 * ページは、そのデッキにあるものだけを渡す（ないものは渡さない）。枚数を数える・選べるかを決める・描くのはここだけ。
 */

/** 形式。穴埋めのあるデッキだけ渡す */
export interface FormRow {
  /** いま穴埋めか */
  cz: boolean;
  onPick: (cz: boolean) => void;
}

/** 区分・重要度・定着度。cards を of で分けて数える */
export interface PickRow<C> {
  /** 数える相手（「すべて」の枚数） */
  cards: readonly C[];
  /** カードがどれに入るか（ないカードは空） */
  of: (c: C) => string | undefined;
  /** 選べるもの（出す順。[値, 名前]）。省くと、cards に出てくる値を出てくる順に使う */
  items?: readonly (readonly [string, string])[];
  /** 選んでいるもの（空＝すべて） */
  values: string[] | undefined;
  onPick: (values: string[]) => void;
}

export interface DeckFilters<C> {
  /** デッキの名前（選ぶ窓の題名の横） */
  title: string;
  form?: FormRow | null;
  sec?: PickRow<C> | null;
  imp?: PickRow<C> | null;
  sta?: PickRow<C> | null;
}

export const FORM_NAMES = { std: '標準', cz: '穴埋め' } as const;

/** 行の中身。先頭が「すべて」。分けられない（全部が同じ1つに入る・どれにも入らない）なら「すべて」だけ */
export function rowItems<C>(r: PickRow<C> | null | undefined): ChoiceItem[] {
  const all = { label: 'すべて', count: r ? r.cards.length : 0, value: '' };
  if (!r) return [all];
  const n = new Map<string, number>();
  for (const c of r.cards) {
    const v = r.of(c) || '';
    n.set(v, (n.get(v) ?? 0) + 1);
  }
  const items = r.items ?? [...n.keys()].filter(Boolean).map((v) => [v, v] as const);
  if (!r.items && (items.length === 0 || (items.length === 1 && !n.has('')))) return [all];
  return [all, ...items.map(([value, label]) => ({ label, count: n.get(value) ?? 0, value }))];
}

function el(cls: string, tag = 'div'): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

/** 選べるものが1つだけの行：押せない、文字だけのチップ */
function only(label: string): HTMLElement {
  const s = el('pickonly', 'span');
  s.textContent = label;
  return s;
}

function chip(label: string, on: boolean, onPick: () => void): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = label;
  b.setAttribute('aria-pressed', String(on));
  b.onclick = onPick;
  return b;
}

/** 4つの行を box に描く */
export function drawFilterRows<C>(box: HTMLElement, d: DeckFilters<C>): void {
  const line = (name: string, fill: (at: HTMLElement) => void) => {
    const row = el('frow');
    const lab = el('flab', 'span');
    lab.textContent = name;
    const at = el('chips');
    fill(at);
    row.append(lab, at);
    return row;
  };
  const pick = (name: string, r: PickRow<C> | null | undefined) =>
    line(name, (at) => {
      const items = rowItems(r);
      if (!r || items.length < 2) at.append(only('すべて'));
      else choiceButton(at, { name, title: d.title, items, values: r.values ?? [], onPick: r.onPick });
    });
  const f = d.form;
  box.replaceChildren(
    line('形式', (at) => {
      if (f) at.append(chip(FORM_NAMES.std, !f.cz, () => f.onPick(false)), chip(FORM_NAMES.cz, f.cz, () => f.onPick(true)));
      else at.append(only(FORM_NAMES.std));
    }),
    pick('区分', d.sec),
    pick('重要度', d.imp),
    pick('定着度', d.sta),
  );
}
