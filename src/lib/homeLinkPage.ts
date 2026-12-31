import { wireHomeLinks } from './homeLink';

/**
 * 勉強ホームの外の静的なページ（英語・古文漢文・地理・一問一答の単語帳、東大リスニング）の index.html から読む。
 * ページの「ホームへ戻る」（a.home）に、全ページ共通の動き（src/lib/homeLink.ts）を付ける。
 * 受験の羅針盤はボタンを src/rashinban/run.ts が足すので、そこで付ける。ホームの中の画面（過去問セット・まちがいカード）は src/components/HomeLink.tsx
 */
wireHomeLinks();
