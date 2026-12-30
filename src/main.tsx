// 見るだけモード（管理者が利用者の画面を見る）のときは、ほかより先に端末の保存を差し替える（src/lib/spectate.ts）
import { showSpectateBar } from './lib/spectate';
// 共通の部品（両サイト同じ）は、各画面の CSS より先に読む（画面の CSS が同じ強さで上書きできるように）
import './lib/parts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, watchTheme } from './lib/theme';
import './styles.css';

applyTheme();
watchTheme();
showSpectateBar('#/admin/progress');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// オフラインでも開けるようにする（本番のみ）
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
