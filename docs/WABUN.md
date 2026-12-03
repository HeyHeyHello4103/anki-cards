# 和文英訳 復習カード（wabun/）

claude.ai のアーティファクトで作っていた「和文英訳 復習カード」を、このサイトに移したページです。
画面と動き（デッキ・出題・評価・キー操作・設定）はアーティファクト版と同じで、変わったのは記録の保存先だけです。

- 開き方：ホームの「和文英訳 復習カードを開く」、または `https://（サイト）/wabun/`
- ログインは暗記カードと共通です（暗記カードでログインしていれば、そのまま開きます）

## ファイル

| ファイル | 中身 |
|---|---|
| `wabun/index.html` | ページ本体。画面・出題・記録の計算はここにあり、`<script type="text/x-wabun" id="app">` の中身はアーティファクト版と同じ |
| `src/wabun/bridge.ts` | カードの読み込み（data.bin を開く）と、記録の保存先を Firestore につなぐ部分 |
| `public/wabun/data.bin` | カードの中身（暗号化） |
| `tools/wabun-data.mjs` | data.bin の書き出し・作り直し |

## カードの中身は暗号化して置く

リポジトリは公開なので、本や問題集の文・模範解答をそのまま置くと誰でも読めてしまいます。
そこで、カードの中身は `public/wabun/data.bin` に AES-256-GCM で暗号化して置き、ページを開いたときに復号します。

- 鍵はリポジトリに入れません。利用者のアカウント（`users/{uid}/wabun/key`）と、開いた端末の localStorage に保存します。
- 最初の鍵は、アーティファクト版から書き出した記録のファイル（`wabun-records.json`）に入っています。
  はじめて開いたときにこのファイルを選ぶと、鍵がアカウントに保存され、次からはどの端末でもログインすればそのまま開きます。

## 記録の保存先

ページは `window.claude.use("db" / "user")`（アーティファクトの保存の仕組み）で記録を読み書きします。
サイトでは `bridge.ts` が同じ形の窓口を用意し、Firestore の次の場所に保存します（`firestore.rules` の `users/{uid}/**` の範囲）。

| パス | 中身 |
|---|---|
| `users/{uid}/wabun/srs-0` 〜 `srs-15` | カードごとの学習記録（キーで16の文書に振り分け） |
| `users/{uid}/wabun/key` | カードの中身を開く鍵 |
| `users/{uid}/wabun/imported` | 記録のファイルを取り込んだ印（取り込み欄を出さないため） |

記録はカードごとに `last`（最後に評価した時刻）が新しいほうを残します。記録のファイルは何度取り込んでも、サイトで進めた分は消えません。
取り込み欄をもう一度出すときは、URL の最後に `#import` を付けて開きます。

## カードを足す・直す

鍵（`WABUN_KEY`）が必要です。

```bash
export WABUN_KEY=...                         # 鍵
node tools/wabun-data.mjs unpack /tmp/wabun  # data.bin の中身を書き出す
# /tmp/wabun/decks.json（和文英訳のデッキ）、cz.json（穴埋めの空所）、files/*.json（英熟語・鉄壁）を直す
node tools/wabun-data.mjs pack /tmp/wabun    # data.bin を作り直す
```

作り直した `public/wabun/data.bin` を `main` に push すると公開されます。書き出したフォルダはリポジトリに入れないでください。
