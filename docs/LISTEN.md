# 東大リスニング（listen/）

claude.ai のアーティファクト「リスニング」（東大 第3問 2001〜2025年の75本・新キムタツ33本・キムタツSuper 30本）を、このサイトに移したページです（2026-12-09、本人の希望）。
**移したあとはサイトが本体です。** 直すときは、このサイトのページ（`listen/index.html`）とデータを直します。

- 開き方：勉強ホームの「リスニング」の欄、または `https://（サイト）/listen/`
- ログインは勉強ホームと共通です（ホームでログインしていれば、そのまま開きます）
- 勉強ホームの入口は利用者みんなに出します（2026-12-11、本人の希望）。東大過去問は利用者みんなが聞けます
- キムタツ2冊（新キムタツ・キムタツSuper）は管理者だけです。音声は管理者だけが読める鍵（`adminkeys/listen`）で暗号化してあり、管理者でないときはトラック一覧・見出し・注記からキムタツを出しません（下の「キムタツ2冊は管理者だけ」）
- 画面と動き（プレーヤー・トラック一覧・設問・マークシート・書き込み・キムタツの解答欄）は移したときのアーティファクト版と同じで、変わったのはデータの読み込み方と記録の保存先だけです

## ファイル

| ファイル | 中身 |
|---|---|
| `listen/index.html` | ページ本体。`<script type="text/x-listen" id="app">` の中身はアーティファクト版とほぼ同じ（音声・設問・放送文の読み込みだけ違う） |
| `src/listen/bridge.ts` | ログインの確認と鍵の用意、データと音声を開く部分、記録をアカウントに送る部分 |
| `src/listen/sync.ts` | 記録をこの端末とアカウントで合わせる決まり（テストは `tests/listen.test.ts`） |
| `public/listen/data.bin` | 東大の設問（2007〜2025年）と放送文（暗号化） |
| `tools/listen-data.mjs` | data.bin の作り直し・書き出しと、音声の暗号化 |
| （別のリポジトリ）`kyotsu-kakomon-data` の `enc/listen/audio/` | 東大の音声（暗号化）。`2001-3A.mp3.bin` など75本 |
| `public/listen/admin/` | キムタツ2冊の音声（管理者の鍵で暗号化）。`kb/1-A.mp3.bin`・`ks/1-A.mp3.bin` など63本 |

## データと音声は暗号化して置く

リポジトリは公開なので、入試の問題文・放送文や、入試・市販教材の音声をそのまま置くと誰でも読めて聞けてしまいます。
そこで、どれも AES-256-GCM で暗号化して置き、ページで復号します。形（KKE1）と鍵は受験の羅針盤・共通テスト過去問演習と同じです（`tools/kke1.mjs`、ブラウザ側は `src/rashinban/kke1.ts`）。

- 鍵は Firestore の `catalog/kakomon` の `key`（読めるのは利用者、書けるのは管理者）。鍵はリポジトリに入れません。
- 一度開いた端末では鍵を覚えておき（localStorage の `listen-key:{uid}`）、次からはすぐ開きます。開くたびに Firestore の鍵と比べ、違っていれば覚え直して開き直します。
- 音声は全部で約200MBあり、GitHub Pages は1つのサイトが1GBまでなので、共通テスト過去問演習の音声と同じ置き場（`kyotsu-kakomon-data`）に置きます。
  同じオリジン（`heyheyhello4103.github.io`）なので、ページから `/kyotsu-kakomon-data/enc/listen/audio/…` をそのまま読めます。
- 音声は選んだときに1本ずつ読み込んで復号し、次の1本も先に用意します。サービスワーカーには保存しません（`public/sw.js`）。

## キムタツ2冊は管理者だけ

2026-12-11 から、キムタツ2冊（`kb/`・`ks/`）の音声は東大過去問とは別の鍵で暗号化しています。

- 鍵は Firestore の `adminkeys/listen` の `key`。ルールで読み書きできるのは管理者だけです（`firestore.rules`）
- 音声はこのサイトの `public/listen/admin/{kb,ks}/<名前>.mp3.bin`（ページから `admin/…` で読む）。前の置き場（`kyotsu-kakomon-data` の `enc/listen/audio/{kb,ks}/`）からは消しました
- 作り直しは GitHub Actions の「東大リスニングのキムタツを管理者の鍵にする」（`.github/workflows/listen-admin-key.yml`、手で動かす）。
  前の鍵で開いて管理者の鍵で暗号化し直したものを、ブランチ `listen-admin-audio` の `public/listen/admin/` に入れて push するので、プルリクエストで main に入れます
- ページ（`src/listen/bridge.ts`）は管理者の鍵が読めたときだけ `LISTEN.kimutatsu` を true にし、キムタツの一覧を出します。管理者の鍵もこの端末に覚えます（localStorage の `listen-key2:{uid}`）
- 前の鍵で暗号化したキムタツの音声は、`kyotsu-kakomon-data` の Git の履歴には残っています。利用者の鍵と履歴を使えば取り出せるので、完全には防げていません

## 記録の保存先

ページの本体はアーティファクト版と同じく、記録を localStorage の3つのキーに置きます（`todai-listening-v1`・`todai-listening-marks-v1`・`todai-listening-qnote-v1`）。
`bridge.ts` がその書き込みを見張り、Firestore の次の場所にも送ります（`firestore.rules` の `users/{uid}/**` の範囲。ルールは変えていません）。

| パス | 中身 |
|---|---|
| `users/{uid}/listen/state` | 聴いた・再生位置・速度・繰り返し・最後に聴いたトラック・キムタツの解答 |
| `users/{uid}/listen/marks` | 東大のマークシートの答え |
| `users/{uid}/listen/ink~<回>` | 設問への書き込み（回ごと。1つの文書は1MBまでのため） |

- どれも `{v: 中身の文字列, at: 変えた時刻}`。開くときにアカウントから読み、文書ごとに新しいほうを残します。この端末の時刻は localStorage の `listen-sync:{uid}` に覚えます。
- 再生中は位置が数秒ごとに変わるので、送るのは10秒ごとにまとめてです。閉じる・別のアプリに移るときはすぐ送ります。
- 電波がないときは、この端末の記録のまま開き、つながったら送ります。

アーティファクト版の記録（claude.ai の中のブラウザ保存）は、サイトには引き継いでいません。

## データを足す・直す

鍵のファイルが必要です（環境変数 `LISTEN_KEY_FILE`、なければ `RASHINBAN_KEY_FILE`。既定は隣のクローンの `../kyotsu-kakomon/.kakomon-key`）。

```bash
node tools/listen-data.mjs unpack /tmp/listen      # data.bin の中身を書き出す（todai-q.json・scripts.json）
# /tmp/listen の中を直す
node tools/listen-data.mjs pack /tmp/listen        # data.bin を作り直す（形を確かめてから）
node tools/listen-data.mjs audio <音声フォルダ>     # 音声を暗号化して ../kyotsu-kakomon-data/enc/listen/audio/ に書く
```

音声を足したときは、`kyotsu-kakomon-data` のほうでもプルリクエストを出します（自動でマージ・公開されます）。**音声が公開されてから**、このサイトの変更をマージします。
平文のフォルダはリポジトリに入れず、終わったら消してください。
