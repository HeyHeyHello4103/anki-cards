/**
 * 開いたままの画面やホーム画面のアプリ、戻る操作で出た前の画面が、古いページのまま残らないようにする
 * （和文英訳 src/wabun/bridge.ts と同じ直し・2026-12-09。地理・古文単語330の index.html から読む。
 * bridge.ts は手でマージするファイルなので、別のファイルにしている）。画面に戻ったときに公開中の版（version.json）を確かめ、
 * 新しくなっていたら読み込み直す。評価した記録は端末（localStorage）にすぐ保存しているので、
 * アカウントへ送る前（20枚ごとの保存の途中）でも消えず、次に開いたときに送られる
 */
function watchVersion() {
  if (__APP_VERSION__ === 'dev') return;
  const check = async () => {
    try {
      const r = await fetch('../version.json', { cache: 'no-store' });
      if (!r.ok) return;
      const { version } = (await r.json()) as { version?: string };
      if (version && version !== __APP_VERSION__) location.reload();
    } catch {
      // 電波がないときは確かめない
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void check();
  });
}

watchVersion();
export {};
