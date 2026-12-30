// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL, NOLIM, choiceButton, openLimits, type ChoiceOpts, type LimDeck, type OpenOpts } from '../src/lib/cardLimits';

// 上限設定の窓と、区分・重要度・定着度を選ぶ窓（src/lib/cardLimits.ts。docs/DESIGN.md「1日の上限」「暗記カードのページ」）
const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => document.querySelector<T>(sel) as T;
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const text = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
const dialog = () => $<HTMLDialogElement>('dialog.lim');

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  dialog()?.close();
});

describe('窓そのもの', () => {
  const show = () => openLimits({ title: 'デッキ', secs: [], value: {}, account: true, onSave: () => {} });
  it('題名を読み上げに伝え、窓に合わせる（スマホでいきなりキーボードを出さない）。何度開いても1つ', () => {
    show();
    show();
    expect(all('dialog')).toHaveLength(1);
    expect(dialog().getAttribute('aria-labelledby')).toBe($('dialog h2').id);
    expect([dialog().open, dialog().autofocus, dialog().tabIndex, document.activeElement]).toEqual([true, true, -1, dialog()]);
  });
  it('入力欄に合ってしまったら外す', () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
      this.querySelector('input')?.focus();
    };
    show();
    expect(document.activeElement).toBe(dialog());
  });
  it('窓の中のキーは、後ろのカードに渡さない', () => {
    const onKey = vi.fn();
    document.addEventListener('keydown', onKey);
    show();
    $('#limN').dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(onKey).not.toHaveBeenCalled();
    document.removeEventListener('keydown', onKey);
  });
  it('後ろ（暗いところ）を押したら閉じる。中を押しても閉じない', () => {
    show();
    $('dialog h2').click();
    expect(dialog().open).toBe(true);
    dialog().click();
    expect(dialog().open).toBe(false);
  });
  it('窓として開けない古いブラウザでも出す', () => {
    HTMLDialogElement.prototype.showModal = () => {
      throw new Error('InvalidStateError');
    };
    show();
    expect(dialog().hasAttribute('open')).toBe(true);
  });
});

describe('上限設定の窓（openLimits）', () => {
  const open = (o: Partial<OpenOpts> = {}) => {
    const saved: LimDeck[] = [];
    openLimits({ title: '鉄壁 <英和>', secs: [{ key: 'A' }, { key: 'B', label: '重要度B' }, { key: '' }], value: { n: 20, r: { A: 30 } }, account: true, onSave: (v) => void saved.push(v), ...o });
    return saved;
  };
  const fields = () => all('dialog input').map((e) => [e.id, (e as HTMLInputElement).value, e.getAttribute('aria-label')]);
  const type = (sel: string, v: string) => ($<HTMLInputElement>(sel).value = v);
  const save = () => $('dialog form').dispatchEvent(new Event('submit', { cancelable: true }));

  it('新規/日と、区分ごとの復習/日。今の数字を入れて出す', () => {
    open();
    expect(text($('dialog h2'))).toBe('上限設定鉄壁 <英和>');
    expect(fields()).toEqual([['limN', '20', '新規/日'], ['limR0', '30', '復習/日 A'], ['limR1', '', '復習/日 重要度B'], ['limR2', '', '復習/日 その他']]);
    expect(all('dialog label').map((l) => [l.getAttribute('for'), text(l)])).toEqual([['limN', '新規/日一覧の順に出す'], ['limR0', 'A'], ['limR1', '重要度B'], ['limR2', 'その他']]);
    expect(text($('.limsub'))).toBe('復習/日');
    expect(text($('.limnote'))).toBe('空欄は上限なし。「今日」に出る復習の上限は、区分の数の合計（1つでも空欄なら上限なし）。数字はアカウントに保存（どの端末でも同じ）。');
  });
  it('区分のないデッキ・区分が1つのデッキは、復習/日も1つ', () => {
    for (const secs of [[], [{ key: 'A' }]]) {
      const saved = open({ secs, value: { r: { [ALL]: 50 } }, account: false, newHint: '試験の順' });
      expect(fields()).toEqual([['limN', '10', '新規/日'], ['limR0', '50', '復習/日']]);
      expect(text($('.limhint'))).toBe('試験の順');
      expect(text($('.limnote'))).toBe('空欄は上限なし。ログインしていないため、この端末だけに保存します。');
      save();
      expect(saved).toEqual([{ n: 10, r: { [ALL]: 50 } }]);
    }
  });
  it('保存：全角も読む。空欄は上限なし。0 は 0', () => {
    const saved = open();
    type('#limN', '');
    type('#limR0', '１０');
    type('#limR1', '0');
    type('#limR2', '99999');
    const e = new Event('submit', { cancelable: true });
    $('dialog form').dispatchEvent(e);
    expect(saved).toEqual([{ n: NOLIM, r: { A: 10, B: 0 } }]);
    expect([e.defaultPrevented, dialog().open]).toEqual([true, false]);
    open({ value: saved[0] });
    expect(fields().map(([, v]) => v)).toEqual(['', '10', '0', '']);
  });
  it('やめる：保存しない', () => {
    const saved = open();
    type('#limN', '5');
    $('dialog .limno').click();
    expect([saved, dialog().open]).toEqual([[], false]);
  });
});

describe('選ぶボタンと窓（choiceButton・openChoice）', () => {
  const items = [{ label: 'すべて', count: 9, value: '' }, { label: '<A>', count: 2, value: 'a' }, { label: '', count: 3, value: 'b' }, { label: 'C', count: 4, value: 'c' }];
  const open = (values: string[] = [], o: Partial<ChoiceOpts> = {}) => {
    const box = document.createElement('div'), got: string[][] = [];
    box.innerHTML = '<i>前の中身</i>';
    document.body.append(box);
    choiceButton(box, { name: '区分', title: '鉄壁', items, values, onPick: (v) => void got.push(v), ...o });
    return { box, got, button: box.firstElementChild as HTMLButtonElement };
  };
  const rows = () => all('.pickrow').map((r) => [text(r.querySelector('.picklb') as Element), text(r.querySelector('.pickn') as Element), r.getAttribute('aria-checked'), !!r.querySelector('.pickck svg')]);
  const checked = () => rows().flatMap(([, , on], i) => (on === 'true' ? [i] : []));
  const press = (i: number) => (all('.pickrow')[i].firstElementChild as HTMLElement).click();

  it('ボタン：選んだものの名前と枚数。絞っているときは印', () => {
    const a = open();
    expect(a.box.children).toHaveLength(1);
    expect([text(a.button), a.button.type, a.button.className, a.button.getAttribute('aria-pressed'), a.button.getAttribute('aria-haspopup'), a.button.getAttribute('aria-label')]).toEqual(['すべて', 'button', 'chip pickbtn', 'false', 'dialog', '区分：すべて（押すと選ぶ）']);
    expect(a.button.querySelector('svg')).not.toBeNull();
    const b = open(['a', 'c']).button;
    expect([text(b), b.getAttribute('aria-pressed')]).toEqual(['<A>・C（6）', 'true']);
    expect(open(['a']).button.getAttribute('aria-pressed')).toBe('true');
    expect(open(['もうない区分']).button.getAttribute('aria-pressed')).toBe('false');
  });
  it('窓：行を押すと ✓ が付く・外れる。「すべて」で全部外す。選んだ順でなく、並びの順で渡す', () => {
    const { got, button } = open(['c']);
    button.click();
    expect(text($('dialog h2'))).toBe('区分鉄壁');
    expect(rows()).toEqual([['すべて', '9枚', 'false', false], ['<A>', '2枚', 'false', false], ['その他', '3枚', 'false', false], ['C', '4枚', 'true', true]]);
    press(1);
    expect(checked()).toEqual([1, 3]);
    press(3);
    expect(checked()).toEqual([1]);
    press(0);
    expect(checked()).toEqual([0]);
    expect(rows()[0][3]).toBe(true);
    press(3);
    press(2);
    $('dialog .win-list').click();   // 行のすき間
    expect(checked()).toEqual([2, 3]);
    $('dialog .limok').click();
    expect([got, dialog().open]).toEqual([[['b', 'c']], false]);
  });
  it('変えずに決めた・やめたときは、何も伝えない', () => {
    const { got, button } = open(['a']);
    button.click();
    $('dialog .limok').click();
    button.click();
    press(2);
    $('dialog .limno').click();
    expect([got, dialog().open]).toEqual([[], false]);
    button.click();
    expect(checked()).toEqual([1]);   // やめた分は残らない
  });
});
