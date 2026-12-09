# 自動マージ

`main` へのプルリクエストは、次の条件をすべて満たすと自動でマージされ、そのまま公開されます（`.github/workflows/automerge-test.yml` と `automerge.yml`）。

1. このリポジトリのブランチから、持ち主（HeyHeyHello4103）が出したもの（フォークからのものは対象外）
2. 下書き（draft）ではない
3. テスト（`npm test`）とビルド（`npm run build`）が通る
4. 手でマージするファイル（`.github/automerge-manual.txt`）を1つも変えていない

4 に当たったときは、どのファイルが当たったかをプルリクエストにコメントで書き、マージはしません。中身を見て手でマージしてください。
自動でマージさせたくないプルリクエストは、下書きにしておきます（下書きで出すか、出したあと「Convert to draft」）。

## 手でマージするもの

データの設定とルールにかかわるものです。一覧は `.github/automerge-manual.txt`。

- Firestore のルール（マージすると Firebase に自動で公開される。[docs/RULES.md](RULES.md)）、ログイン・Firebase の設定、利用者の名簿・招待コード
- 記録の保存・同期（保存のキーや形）
- 鍵と暗号、データの置き場
- 依存するパッケージ（`package.json` など）
- この仕組み自身（`.github/` の中。一覧もここにある）

画面の見た目、勉強ホームの入口、和文英訳・羅針盤のページ本体とデータ（`wabun/`・`public/wabun/`・`rashinban/`・`public/rashinban/`）などは自動でマージされます。

## しくみ

- 「自動マージのテスト」（`automerge-test.yml`、`pull_request`）が、プルリクエストの中身のテストとビルドを読む権限だけで動かします。
- それが通ると「自動マージ」（`automerge.yml`、`workflow_run`）が続きを行います。`workflow_run` は `main` の版の workflow で動き、判定には `main` の版の一覧と判定スクリプト（`.github/automerge-check.mjs`）を使います。プルリクエストの側でこれらを書き換えても判定には効きません（`.github/` を変えるプルリクエストはそもそも手でマージ）。このジョブはプルリクエストの中身を動かしません。
- マージするのは、テストしたコミットが今もプルリクエストの先頭であるときだけです（`--match-head-commit`）。
- `GITHUB_TOKEN` でマージしたときは公開の workflow がひとりでに動かないので、マージのあと `deploy.yml` を呼びます。
- GitHub は 2026-12-02 から、公開リポジトリでの `pull_request_target` を初期設定で止めているので、使っていません。
