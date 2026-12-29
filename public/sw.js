// 一度開いた画面ファイルを端末に保存し、電波がなくても開けるようにする。
// カードと学習記録は Firebase 側の仕組みで端末に保存される。
const CACHE = 'anki-cards-v2';
// 勉強ホームとは別のページ（vite.config.ts の入口と同じ）
const PAGES = ['wabun', 'kobun330', 'chiri', 'ichimon', 'rashinban', 'listen'];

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
  // 勉強ホームとは別のページ（PAGES）は、別の名前で保存する。ページを足したら PAGES にも足す（足し忘れると、
  // 電波がないときに勉強ホームとそのページが入れ替わる。tests/sw.test.ts で vite.config.ts の入口と比べている）
  if (req.mode === 'navigate') {
    const dir = PAGES.find((p) => url.pathname.includes('/' + p + '/'));
    const page = dir ? './' + dir + '/' : './';
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          // 失敗のページ（404 など）は控えにしない
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(page, copy));
          }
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
