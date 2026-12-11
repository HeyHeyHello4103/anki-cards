# Firestore のルールの公開

`firestore.rules` を変えたプルリクエストをマージすると、GitHub Actions（`.github/workflows/rules.yml`）が Firebase に公開します（2026-12-10・12-11、本人の希望「自動公開の仕組みを作って」）。
Firebase コンソールに貼る手間はなくなります。

- `firestore.rules` は手でマージするファイル（docs/AUTOMERGE.md）なので、公開されるのは持ち主が中身を見てマージしたときだけ
- 公開されたかは、GitHub の Actions の「Firestore のルールを公開」で見られる（緑なら公開済み。公開前のルールとの違いもそこに出る）
- うまくいかないとき（赤）は、今までどおり Firebase コンソール「Firestore Database → ルール」に `firestore.rules` を貼って「公開」すれば同じことになる
- 共通テスト過去問演習（kyotsu-kakomon）も同じルールを使う。ルールはこのリポジトリの `firestore.rules` だけで管理する（コンソールで直接直すと、次にマージしたときに上書きされる）

手で動かすこともできます（Actions → 「Firestore のルールを公開」→ Run workflow、ブランチは main）。

- `check`（初めの値）：公開中のルールと `main` の `firestore.rules` の違いを出し、文法を確かめるだけ。何も変えない
- `publish`：`main` の `firestore.rules` を公開する（同じなら何もしない）

## しくみ（鍵は使わない）

鍵（パスワードのようなファイル）は作らず、どこにも置きません。GitHub の Secrets にも何も入れません。

- GitHub Actions が、実行のたびに GitHub から短い期限の証明書（OIDC のトークン）をもらう
- Google Cloud の「Workload Identity 連携」（プール `github`・プロバイダ `anki-cards`）が、それが **HeyHeyHello4103/anki-cards の main** からのものかを確かめる（ほかのリポジトリ・ほかのブランチ・フォークからは入れない）
- 確かめられたら、サービスアカウント `firestore-rules-deploy` として5分だけ動ける。このアカウントのロールは **Firebase Rules 管理者**（`roles/firebaserules.admin`）だけで、データの読み書き・利用者の名簿・ログインの設定には触れない
- 公開は Firebase Rules API を直接呼ぶ（`.github/rules-deploy.sh`）。新しいルールを作る（ここで文法が確かめられる）→ 公開中のルールにする → 読み直して確かめる

## 最初に1回だけ：準備（持ち主）

Firebase と同じ Google アカウントで行います。スマホのブラウザでもできます（どの画面も、上の検索欄に名前を入れれば開けます。表示の言葉は少し違うことがあります）。

### A. 画面で行う（スマホ向け）

1. Google Cloud コンソール（console.cloud.google.com）を開き、上のプロジェクト名の所でプロジェクト `anki-cards-81b14` を選ぶ
2. 使う機能を2つ有効にする
   - 上の検索欄に `IAM Service Account Credentials API` と入れて開き、「有効にする」
   - 同じように `Security Token Service API` を開き、「有効にする」（「管理」と出ていればもう有効）
3. ルールの公開だけをするアカウントを作る
   - 検索欄に「サービス アカウント」と入れて開き、「＋ サービス アカウントを作成」
   - サービス アカウント名：`firestore-rules-deploy`（ID も同じになる）→「作成して続行」
   - 「ロールを選択」で `Firebase Rules 管理者`（英語なら Firebase Rules Admin）を選ぶ →「続行」→「完了」
4. GitHub から入る入口を作る
   - 検索欄に「Workload Identity 連携」と入れて開き、「始める」または「＋ プールを作成」
   - 名前：`github`（プール ID も `github`）→「続行」
   - プロバイダの選択：`OpenID Connect（OIDC）`
   - プロバイダ名：`anki-cards`（プロバイダ ID も `anki-cards`）
   - 発行元（URL）：`https://token.actions.githubusercontent.com`
   - オーディエンス：「デフォルトのオーディエンス」のまま →「続行」
   - 属性のマッピング：`google.subject` の右に `assertion.sub`。「マッピングを追加」で、左に `attribute.repository`、右に `assertion.repository`
   - 属性条件（「条件を追加」）：次の1行をそのまま貼る

     ```
     assertion.repository_owner_id=='349654292' && assertion.repository=='HeyHeyHello4103/anki-cards' && assertion.ref=='refs/heads/main'
     ```

   - 「保存」
5. 入口から来た GitHub に、そのアカウントとして動くことを許す
   - 4 で作ったプール `github` の画面で「アクセスを許可」
   - 「サービス アカウントの権限借用を使用してアクセス権を付与」を選ぶ
   - サービス アカウント：`firestore-rules-deploy`
   - プリンシパル：「フィルタに一致する ID のみ」→ 属性名 `repository`、属性値 `HeyHeyHello4103/anki-cards` →「保存」
   - 「アプリケーションの構成」という窓が出たら、何も入れずに閉じる

`349654292` は持ち主の GitHub のアカウントの番号で、同じ名前のリポジトリを別の人が作っても入れないようにしている。

### B. Cloud Shell で行う（パソコン向け）

A と同じことを1行で行います。Google Cloud コンソールでプロジェクト `anki-cards-81b14` を開き、右上の「Cloud Shell をアクティブにする」（`>_` の形）を押して、下の1行を貼って Enter。最後に「✅ 準備が終わりました」と出れば完了（何度動かしても同じ結果。すでにあるものはそのまま）。

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/HeyHeyHello4103/anki-cards/main/tools/rules-setup.sh)
```

中身は `tools/rules-setup.sh`。`860542568212` はこのプロジェクトの番号（`src/firebaseConfig.ts` の `messagingSenderId` と同じ）。

### 準備のあと

Actions の「Firestore のルールを公開」を `check` で動かして緑になれば、準備はできています（ルールは変わりません）。そのあとは `firestore.rules` を変えた PR をマージすれば公開されます。

止めたいときは、Google Cloud の「Workload Identity 連携」でプロバイダ `anki-cards` を無効にするか、サービスアカウント `firestore-rules-deploy` を削除します（止めると公開は赤になり、コンソールに貼る形に戻ります）。
