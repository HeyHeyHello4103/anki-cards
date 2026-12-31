import { useEffect, useRef } from 'react';
import { wireHomeLink } from '../lib/homeLink';

/**
 * 勉強ホームへ戻るボタン（枠つきの丸いボタン）。両サイトの全ページで同じ形・同じ位置にそろえる（docs/DESIGN.md）。
 * 和文英訳などの静的なページと共通テスト過去問演習は同じ形を .home で、受験の羅針盤は src/rashinban/run.ts が足す。
 * 押したときの動きも全ページ共通（src/lib/homeLink.ts）。ここはホームの中の画面なので、ふつうのリンクのまま「#/」へ移る
 */
export function HomeLink() {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => (ref.current ? wireHomeLink(ref.current) : undefined), []);
  return (
    <a ref={ref} className="home" href="#/">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 11l9-7 9 7" />
        <path d="M5 10v10h14V10" />
      </svg>
      ホームへ戻る
    </a>
  );
}
