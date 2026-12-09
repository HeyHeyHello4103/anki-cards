# Firestore のルールの公開

`firestore.rules` を変えたプルリクエストをマージすると、GitHub Actions（`.github/workflows/rules.yml`）が Firebase に公開します（2026-12-10、本人の希望「ルール自動変更はしてくれんの？」）。
Firebase コンソールに貼る手間はなくなります。

- `firestore.rules` は手でマージするファイル（docs/AUTOMERGE.md）なので、公開されるのは持ち主が中身を見てマージしたときだけ
- 公開されたかは、GitHub の Actions の「Firestore のルールを公開」で見られる（緑なら公開済み）
- うまくいかないとき（赤）は、今までどおり Firebase コンソール「Firestore Database → ルール」に `firestore.rules` を貼って「公開」すれば同じことになる
- 共通テスト過去問演習（kyotsu-kakomon）も同じルールを使う。ルールはこのリポジトリの `firestore.rules` だけで管理する（コンソールで直接直すと、次にマージしたときに上書きされる）

## 最初に1回だけ：鍵を登録する（持ち主）

ルールを公開するためだけの鍵（サービスアカウントの鍵）を作り、GitHub に登録します。鍵は AI に見せず、持ち主だけが扱います。

1. Google Cloud コンソールで、プロジェクト `anki-cards-81b14` の「IAM と管理 → サービス アカウント」を開き、「サービス アカウントを作成」
   - 名前：`firestore-rules-deploy`（何でもよい）
   - ロール：**Firebase Rules 管理者**（Firebase Rules Admin, `roles/firebaserules.admin`）と **Service Usage ユーザー**（Service Usage Consumer, `roles/serviceusage.serviceUsageConsumer`）の2つだけ
2. 作ったサービスアカウントを開き、「鍵 → 鍵を追加 → 新しい鍵を作成 → JSON」。JSON のファイルがダウンロードされる
3. GitHub の anki-cards の「Settings → Secrets and variables → Actions → New repository secret」
   - Name：`FIREBASE_RULES_KEY`
   - Secret：ダウンロードした JSON の中身をすべて貼る
4. ダウンロードした JSON のファイルは消す（GitHub に入れたので要らない。手元に残さない）

登録したら、Actions の「Firestore のルールを公開」を「Run workflow」で1回動かすと、今の `main` のルールが公開されます（マージしたときは自動）。

この鍵でできるのはルールの公開と、使える機能の確認だけです。データの読み書き・利用者の名簿・ログインの設定には触れません。
鍵を止めたいときは、サービスアカウントの「鍵」で削除するか、Secrets から消します（消すと、公開は赤になり、コンソールに貼る形に戻ります）。
