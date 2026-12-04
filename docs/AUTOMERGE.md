# 自動マージ

`main` へのプルリクエストは、次の条件をすべて満たすと自動でマージされ、そのまま公開されます（`.github/workflows/automerge.yml`）。

1. このリポジトリのブランチから、持ち主（HeyHeyHello4103）が出したもの（フォークからのものは対象外）
2. 下書き（draft）ではない
3. テスト（`npm test`）とビルド（`npm run build`）が通る
4. 手でマージするファイル（`.github/automerge-manual.txt`）を1つも変えていない

4 に当たったときは、どのファイルが当たったかをプルリクエストにコメントで書き、マージはしません。中身を見て手でマージしてください。
自動でマージさせたくないプルリクエストは、下書きにしておきます（下書きで出すか、出したあと「Convert to draft」）。

## 手でマージするもの

データの設定とルールにかかわるものです。一覧は `.github/automerge-manual.txt`。

- Firestore のルール、ログイン・Firebase の設定、利用者の名簿・招待コード
- 記録の保存・同期（保存のキーや形）
- 鍵と暗号、データの置き場
- 依存するパッケージ（`package.json` など）
- この仕組み自身（`.github/` の中。一覧もここにある）

画面の見た目、勉強ホームの入口、和文英訳・羅針盤のページ本体とデータ（`wabun/`・`public/wabun/`・`rashinban/`・`public/rashinban/`）などは自動でマージされます。

## しくみ

- `pull_request_target` で動くので、workflow と `.github/` の中身は `main` の版が使われます。プルリクエストの側でこれらを書き換えても、その判定には効きません。
- プルリクエストの中身（テスト・ビルド）は読む権限だけで動かし、マージは別のジョブが `main` の版の判定スクリプト（`.github/automerge-check.mjs`）で行います。
- マージするのは、テストを通ったのと同じコミットだけです（`--match-head-commit`）。
- `GITHUB_TOKEN` でマージしたときは公開の workflow がひとりでに動かないので、マージのあと `deploy.yml` を呼びます。
