# Firestore のルールの公開

`firestore.rules` を変えたプルリクエストをマージすると、GitHub Actions（`.github/workflows/rules.yml`）が Firebase に公開します（2026-12-10、本人の希望「ルール自動変更はしてくれんの？」）。
Firebase コンソールに貼る手間はなくなります。

- `firestore.rules` は手でマージするファイル（docs/AUTOMERGE.md）なので、公開されるのは持ち主が中身を見てマージしたときだけ
- 公開されたかは、GitHub の Actions の「Firestore のルールを公開」で見られる（緑なら公開済み）
- うまくいかないとき（赤）は、今までどおり Firebase コンソール「Firestore Database → ルール」に `firestore.rules` を貼って「公開」すれば同じことになる
- 共通テスト過去問演習（kyotsu-kakomon）も同じルールを使う。ルールはこのリポジトリの `firestore.rules` だけで管理する（コンソールで直接直すと、次にマージしたときに上書きされる）

## しくみ（鍵は使わない）

鍵（パスワードのようなファイル）は作らず、どこにも置きません（本人の希望・2026-12-10「鍵は勝手に取れないのか」を受けて、手間と危なさを減らした）。

- GitHub Actions が、実行のたびに GitHub から短い期限の証明書（OIDC のトークン）をもらう
- Google Cloud の「Workload Identity 連携」（プール `github`・プロバイダ `anki-cards`）が、それが **HeyHeyHello4103/anki-cards の main** からのものかを確かめる（ほかのリポジトリ・ほかのブランチ・フォークからは入れない）
- 確かめられたら、サービスアカウント `firestore-rules-deploy` として動ける。このアカウントのロールは **Firebase Rules 管理者**（`roles/firebaserules.admin`）と **Service Usage ユーザー**（`roles/serviceusage.serviceUsageConsumer`）だけで、データの読み書き・利用者の名簿・ログインの設定には触れない

## 最初に1回だけ：準備（持ち主）

1. Google Cloud コンソールでプロジェクト `anki-cards-81b14` を開き、右上の「Cloud Shell をアクティブにする」（`>_` の形）を押す（初めてなら「承認」を押す）
2. 下の命令をまとめて貼って Enter（1分ほど。「already exists」と出たものは、もうできているので大丈夫）

```bash
P=anki-cards-81b14
R=HeyHeyHello4103/anki-cards
SA=firestore-rules-deploy@$P.iam.gserviceaccount.com
gcloud config set project $P
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com
gcloud iam service-accounts create firestore-rules-deploy --display-name="Firestore rules deploy (GitHub Actions)"
gcloud projects add-iam-policy-binding $P --member="serviceAccount:$SA" --role=roles/firebaserules.admin --condition=None
gcloud projects add-iam-policy-binding $P --member="serviceAccount:$SA" --role=roles/serviceusage.serviceUsageConsumer --condition=None
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc anki-cards --location=global --workload-identity-pool=github --display-name="anki-cards" --issuer-uri="https://token.actions.githubusercontent.com" --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" --attribute-condition="assertion.repository_owner_id=='349654292' && assertion.repository=='$R' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser --member="principalSet://iam.googleapis.com/projects/860542568212/locations/global/workloadIdentityPools/github/attribute.repository/$R"
```

（`860542568212` はこのプロジェクトの番号。`src/firebaseConfig.ts` の `messagingSenderId` と同じ。`349654292` は持ち主の GitHub のアカウントの番号で、同じ名前のリポジトリを別の人が作っても入れないようにしている）

準備のあとは、`firestore.rules` を変えた PR をマージすれば公開されます。Actions の「Firestore のルールを公開」を「Run workflow」（main で）で動かしても、今の `main` のルールが公開されます。

止めたいときは、Google Cloud の「IAM と管理 → Workload Identity 連携」でプロバイダ `anki-cards` を無効にするか、サービスアカウント `firestore-rules-deploy` を削除します（止めると公開は赤になり、コンソールに貼る形に戻ります）。
