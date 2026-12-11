// 一度開いた画面ファイルを端末に保存し、電波がなくても開けるようにする。
// カードと学習記録は Firebase 側の仕組みで端末に保存される。
const CACHE = 'anki-cards-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 東大リスニングの音声（kyotsu-kakomon-data の enc/listen/audio/。1本 1〜2MB で全部で約200MB）はここには保存しない（ブラウザに任せる）
  // キムタツ2冊の音声（このサイトの listen/admin/。管理者の鍵で暗号化）も同じ
  if (url.pathname.includes('/enc/listen/audio/') || url.pathname.includes('/listen/admin/')) return;

  // ページ本体は最新を優先し、つながらなければ保存したものを使う。
  // ブラウザのキャッシュに古いページが残っていても、必ずサーバーに確認する。
  // 和文英訳 復習カード（wabun/）・受験の羅針盤（rashinban/）・地理 一問一答カード（chiri/）・古文単語330 復習カード（kobun330/）・東大リスニング（listen/）は
  // 勉強ホームとは別のページなので、別の名前で保存する
  if (req.mode === 'navigate') {
    const page = url.pathname.includes('/wabun/')
      ? './wabun/'
      : url.pathname.includes('/rashinban/')
        ? './rashinban/'
        : url.pathname.includes('/chiri/')
          ? './chiri/'
          : url.pathname.includes('/kobun330/')
            ? './kobun330/'
            : url.pathname.includes('/listen/')
              ? './listen/'
              : './';
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(page, copy));
          return res;
        })
        .catch(() => caches.match(page).then((r) => r || Response.error())),
    );
    return;
  }

  // ファイル名にハッシュが付いた assets は中身が変わらないので、保存したものを優先する
  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // それ以外（アイコンなど）は最新を優先
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || Response.error())),
  );
});
