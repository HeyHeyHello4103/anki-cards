// 一度開いた画面ファイルを端末に保存し、電波がなくても開けるようにする。
// カードと学習記録は Firebase 側の仕組みで端末に保存される。
const CACHE = 'anki-cards-v2';
// 電波が弱く返事が来ないとき、控えに切り替えるまでの待ち時間（ミリ秒）。返事の頭が届けば、中身が届き終わるのは待つ（遅いだけの電波では最新を使う）
const WAIT = 4000;

/**
 * 最新を優先するが、WAIT のあいだ返事が来なければ、控えがあれば控えを出す（2026-12-31）。
 * 前は待つ時間に上限がなく、電波が弱い（つながっているのに返事が来ない）と、控えがあっても真っ白のまま待ち続けた
 * （利用者の声「ずっと接続できないときがある」）。控えを出したあとも最新の受け取りは続け、届いたら控えを新しくする（次に開いたときに使う）。
 * 控えがなければ最新を待つ。つながらなければ控え、控えもなければ失敗。失敗のページ（404 など）は控えにしない。
 */
function fresh(e, go, key) {
  let saved = Promise.resolve();
  const net = go().then((res) => {
    if (res.ok) {
      const copy = res.clone();
      saved = caches.open(CACHE).then((c) => c.put(key, copy));
    }
    return res;
  });
  // 控えを出したあとも、最新を受け取って控えにし終えるまで止めない
  e.waitUntil(net.then(() => saved, () => {}));
  return new Promise((resolve) => {
    let done = false;
    const fin = (r) => {
      if (!done) {
        done = true;
        resolve(r);
      }
    };
    const t = setTimeout(() => caches.match(key).then((hit) => hit && fin(hit)), WAIT);
    net.then(
      (res) => {
        clearTimeout(t);
        fin(res);
      },
      () => {
        clearTimeout(t);
        caches.match(key).then((hit) => fin(hit || Response.error()));
      },
    );
  });
}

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

  // ページ本体は最新を優先し、つながらない・返事が来ないときは保存したものを使う（fresh）。
  // ブラウザのキャッシュに古いページが残っていても、必ずサーバーに確認する。
  // 勉強ホームとは別のページ（PAGES）は、別の名前で保存する。ページを足したら PAGES にも足す（足し忘れると、
  // 電波がないときに勉強ホームとそのページが入れ替わる。tests/sw.test.ts で vite.config.ts の入口と比べている）
  if (req.mode === 'navigate') {
    const dir = PAGES.find((p) => url.pathname.includes('/' + p + '/'));
    const page = dir ? './' + dir + '/' : './';
    e.respondWith(fresh(e, () => fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), page));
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

  // 新しい版の確かめ（version.json）は、古い控えを出すと確かめにならないので、返事を待つ（つながらなければ控え）
  if (url.pathname.endsWith('/version.json')) {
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
    return;
  }

  // それ以外（カードのデータ data.bin・アイコンなど）も最新を優先し、返事が来なければ控え（fresh）
  e.respondWith(fresh(e, () => fetch(req), req));
});
