/**
 * 暗記カードのページ（英語・古文漢文・地理・一問一答）の上のデッキの列を、横にスライドして見る形にする
 * （本人の希望・2026-12-25「数増やした時に見栄え悪いから全部のやつこれサイズ合わせてスライドにせん？」）。
 *
 * - デッキのボタンはどの列も同じ幅（src/lib/deckSlide.css の --deck-w）。入りきらない列は横にスライドし、‹ › で1つずつ送れる
 *   （勉強ホームの入口の列 src/pages/Portal.tsx の SlideRow と同じ形）。
 * - 高さはページの中でいちばん高いボタンにそろえる（スマホで名前が2行になるデッキがあっても、ほかの列と同じ大きさにする）。
 * - ページは押すたびに drawDecks で列を作り直すので、列ごとのスライドの位置をここで覚えて戻す。
 *   はじめて描いたときと、選んでいるデッキが変わったときだけ、選んでいるデッキが見えるところまで送る。
 *
 * src/cards/screen.ts の drawDecks が、最後に slideDecks(document.getElementById("decks")) を呼ぶ。
 * 列の形は「<div><p class="dglab">名前</p><div class="decks"><button class="deck">…</button>…</div></div>」が並んだもの。
 */

type RowMemo = { left: number; pressed: string | null };

/** 列の名前（.dglab）→ スライドの位置と、最後に描いたときに選んでいたデッキ */
const memo = new Map<string, RowMemo>();
let lastBox: HTMLElement | null = null;

/** ボタンの左右が列の見えている範囲に入っているか（列の内側の余白 3px の分は少しはみ出してもよい） */
function fullyVisible(row: HTMLElement, tile: HTMLElement): boolean {
  const l = tile.offsetLeft - row.offsetLeft;
  return l >= row.scrollLeft - 1 && l + tile.offsetWidth <= row.scrollLeft + row.clientWidth + 1;
}

/** ボタン1つ分（すき間を含む）。ボタンがなければ列の幅の 8 割 */
function stepOf(row: HTMLElement): number {
  const tile = row.querySelector<HTMLElement>('.deck');
  return tile ? tile.offsetWidth + (parseFloat(getComputedStyle(row).columnGap) || 0) : row.clientWidth * 0.8;
}

/** 名前の「・」の後ろに折り返してよい印（<wbr>）を入れる（スマホで「動詞句・前置詞句・副詞句」が語の途中で折れないように） */
function breakAtDots(box: HTMLElement) {
  for (const dn of box.querySelectorAll<HTMLElement>('.deck .dn')) {
    const t = dn.textContent ?? '';
    if (dn.children.length || !t.includes('・')) continue;
    dn.textContent = '';
    t.split('・').forEach((part, i, all) => {
      dn.append(part + (i < all.length - 1 ? '・' : ''));
      if (i < all.length - 1) dn.append(document.createElement('wbr'));
    });
  }
}

/** ページの中のボタンの高さを、いちばん高いものにそろえる */
function equalize(box: HTMLElement) {
  const tiles = [...box.querySelectorAll<HTMLElement>('.deck')];
  box.style.removeProperty('--deck-h');
  const h = Math.max(0, ...tiles.map((t) => t.offsetHeight));
  if (h) box.style.setProperty('--deck-h', h + 'px');
}

function addArrows(wrap: HTMLElement, row: HTMLElement) {
  const nav = document.createElement('div');
  nav.className = 'dsarr';
  const mk = (dir: 1 | -1) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = dir < 0 ? '‹' : '›';
    b.setAttribute('aria-label', dir < 0 ? '前のデッキ' : '次のデッキ');
    b.onclick = () => row.scrollBy({ left: dir * stepOf(row), behavior: 'smooth' });
    return b;
  };
  const prev = mk(-1), next = mk(1);
  nav.append(prev, next);
  wrap.append(nav);
  const update = () => {
    const over = row.scrollWidth > row.clientWidth + 4;
    nav.hidden = !over;
    prev.disabled = row.scrollLeft <= 4;
    next.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 4;
  };
  update();
  return update;
}

/** drawDecks の最後に呼ぶ。box はデッキの列をまとめた要素（#decks） */
export function slideDecks(box: HTMLElement | null) {
  if (!box) return;
  lastBox = box;
  breakAtDots(box);
  equalize(box);
  for (const g of [...box.children] as HTMLElement[]) {
    const row = g.querySelector<HTMLElement>(':scope > .decks');
    if (!row) continue;
    const name = g.querySelector('.dglab')?.textContent ?? '';
    // ‹ › を列の左右の端に重ねるため、列を包む（列と ‹ › の位置の基準）
    const wrap = document.createElement('div');
    wrap.className = 'dsrow';
    row.replaceWith(wrap);
    wrap.append(row);
    const pressedEl = row.querySelector<HTMLElement>('.deck[aria-pressed="true"]');
    // 選んでいるデッキは並びの位置と名前で見分ける（枚数の表示は解くたびに変わるので使わない）
    const pressed = pressedEl ? [...row.children].indexOf(pressedEl) + ':' + (pressedEl.querySelector('.dn')?.textContent ?? '') : null;
    const m = memo.get(name);
    row.scrollLeft = m ? m.left : 0;
    // はじめて描いたとき・選んでいるデッキが変わったときだけ、選んでいるデッキが見えるところまで送る（スライドして眺めているときは動かさない）
    // 送るときは、そのデッキが左端に来る位置（止まる位置と同じ。右端まで来たらそこで止まる）
    if (pressedEl && (!m || m.pressed !== pressed) && !fullyVisible(row, pressedEl)) row.scrollLeft = pressedEl.offsetLeft - row.offsetLeft - 3;
    memo.set(name, { left: row.scrollLeft, pressed });
    const update = addArrows(wrap, row);
    row.addEventListener(
      'scroll',
      () => {
        const cur = memo.get(name);
        memo.set(name, { left: row.scrollLeft, pressed: cur ? cur.pressed : pressed });
        update();
      },
      { passive: true },
    );
  }
}

// 画面の幅が変わったら（向きを変えたときなど）、高さのそろえと ‹ › を直す
if (typeof window !== 'undefined') {
  let t: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!lastBox || !lastBox.isConnected) return;
      equalize(lastBox);
      for (const row of lastBox.querySelectorAll<HTMLElement>('.decks')) row.dispatchEvent(new Event('scroll'));
    }, 100);
  });
}
