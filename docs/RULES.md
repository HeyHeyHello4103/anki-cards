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

1. Google Cloud コンソールでプロジェクト `anki-cards-81b14` を開き、右上の「Cloud Shell をアクティブにする」（`>_` の形）を押す（初めてなら「承認」を押す）。スマホでもできる
2. 下の1行を貼って Enter（1分ほど。最後に「✅ 準備が終わりました」と出れば完了。何度動かしても同じ結果になる）

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/HeyHeyHello4103/anki-cards/main/tools/rules-setup.sh)
```

中身は `tools/rules-setup.sh`（使う機能を有効にする・ルールの公開だけのアカウントを作る・権限を付ける・GitHub からの入口を作る・anki-cards の main からだけ入れるようにする）。
`860542568212` はこのプロジェクトの番号（`src/firebaseConfig.ts` の `messagingSenderId` と同じ）、`349654292` は持ち主の GitHub のアカウントの番号で、同じ名前のリポジトリを別の人が作っても入れないようにしている。

準備のあとは、`firestore.rules` を変えた PR をマージすれば公開されます。Actions の「Firestore のルールを公開」を「Run workflow」（main で）で動かしても、今の `main` のルールが公開されます。

止めたいときは、Google Cloud の「IAM と管理 → Workload Identity 連携」でプロバイダ `anki-cards` を無効にするか、サービスアカウント `firestore-rules-deploy` を削除します（止めると公開は赤になり、コンソールに貼る形に戻ります）。
