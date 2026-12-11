# Claudeの案を毎朝サーバー側で作る

勉強ホームの「Claudeの案」（docs/TODAY.md）を、持ち主の組織の Claude API で、オンにした利用者の分だけ毎朝作ります（2026-12-11、本人の希望「俺の組織のAPI使ってしたい」「無料トークンの範囲内のみで、残り何割かも見えるように」）。

- 毎朝 5:12（日本時間）に GitHub Actions（`.github/workflows/claude-offer.yml`）が動き、6:15 にもう一度見る（予備。今日の案がまだない人の分だけ作るので、1回目で作れた日はトークンを使わない）。GitHub の定時実行は混むと遅れたり抜けたりするため（2026-12-12 の 5:30 は起動されなかった。本人の希望で 5:12 と予備に変更）。また、リポジトリに60日動きがないと GitHub が止める
- 利用者は「＋ 追加」の中の「毎朝自動でClaudeの案を受け取る」をオンにした人だけ（`users/{uid}/home/offer` の `auto: true`）。オンにすると合言葉がなければ作る
- 作るのは、この1週間に勉強ホームか共通テスト過去問演習を使った人だけ（要約 `users/{uid}/digest/{合言葉}` の日付で見る）。今日の案がもう届いている人（毎朝の Claude が書いた・この仕組みがもう書いた）は作らない
- Claude に送るのは要約の文（`home.text` と `kyotsu.md`）と今日の日付だけ。名前・メールアドレス・uid は送らない
- 答えは優先度の高い順の項目と、項目ごとの目安の分（記録から決める。2026-12-11 から）。firestore.rules の inbox と同じ形（1〜8個、1つ60字まで、`mins` は項目と同じ数、note 200字まで）に整えて `users/{uid}/inbox/{合言葉}` に書く
- 共通テスト過去問の回と解き直し（「共テ … （設問別・大問別・通し・解き直し）」）は目安を 0 にする（2026-12-11 から。本人が時間を入れると大問数が出る。docs/TODAY.md「共通テストの回の時間」）。上限の計算では1つ60分と見込んで、ほかの項目を落とす
- 目安の合計はその日の上限まで：平日 8時間、休日 16時間（2026-12-11 から）。平日か休日かは勉強ホームの要約の「平日と休日」の行で読み（本人の切り替えと祝日を含む）、なければ土日を休日とする。依頼文で上限を伝え、答えが超えたら優先度の低い項目から落とす
- リポジトリは公開なので、Actions のログには人数とトークンの数だけを出す（uid・記録・案の中身は出さない）

## トークンの上限と残り

- 上限は GitHub の Variables の `CLAUDE_TOKEN_LIMIT`（数字）。決まっていないときは Claude を呼ばない
- 1人分を頼む前に、入力のトークン数を数え（`count_tokens`）、それに答えの最大の長さ（3000）を足しても上限に収まるときだけ頼む。収まらなければ残りの人の分は作らずに止まる
- 使った数は、答えに付いてくる数（入力・キャッシュ・出力の合計）を足していく。記録は `stats/claude-offer`（管理者だけが読める）
- 区切りは Variables の `CLAUDE_TOKEN_PERIOD`：`month`（初めの値。学習日の月が変わると0から）／`total`（区切らずにずっと足す）
- 残りの割合は、サイトの「管理 → 学習状況」のいちばん上と、Actions の実行結果のまとめに出る。管理者のときは、ホームの「今日やること」の下にも小さく出る（2026-12-12、本人の希望「管理者だけ残りのパーセンテージサイトで見れるように」）。管理者以外には出さず、stats もルールで管理者しか読めない
- 数えているのはこの仕組みが使った分だけ。同じ組織の鍵をほかに使った分は入らない。組織に残っている量そのものはここからは読めないので、上限の数は持ち主が決める
- 使うモデルは Variables の `CLAUDE_MODEL`（初めの値 `claude-opus-5-5`。軽いモデルにしたいときは `claude-haiku-5-5`）。考える量は少なめ（effort `low`）

## 最初に1回だけ：準備（持ち主）

### 1. Google Cloud のアカウントを作る

Firestore を読み書きするためだけのサービスアカウント `claude-offer` を作り、GitHub の入口（ルールの自動公開で作ったもの。docs/RULES.md）から使えるようにします。鍵は作りません。

Google Cloud コンソールでプロジェクト `anki-cards-81b14` を開き、右上の「Cloud Shell をアクティブにする」（`>_`）を押して、下の1行を貼って Enter。最後に「✅ 準備が終わりました」と出れば完了。

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/HeyHeyHello4103/anki-cards/main/tools/claude-offer-setup.sh)
```

画面で行うときは、docs/RULES.md の「A. 画面で行う」の 3 と 5 を、名前を `claude-offer`、ロールを `Cloud Datastore ユーザー`（英語なら Cloud Datastore User）にして行います。

### 2. Claude API の鍵を GitHub に入れる

1. Claude Console（platform.claude.com）の API keys で「Create key」。Scope はワークスペースを1つ選ぶ
2. 表示された鍵をコピーし、GitHub のリポジトリ → Settings → Secrets and variables → Actions → **Secrets** の「New repository secret」。Name は `ANTHROPIC_API_KEY`、Secret に鍵を貼って保存
3. 鍵はチャット・コード・ほかの場所には貼らない

鍵がないうちは、毎朝のワークフローは何もせずに終わります。

### 3. 上限を決める

同じ画面の **Variables** の「New repository variable」で、Name `CLAUDE_TOKEN_LIMIT`、Value に使ってよいトークンの数（数字だけ）。区切らずに合計で数えたいときは `CLAUDE_TOKEN_PERIOD` に `total`。

### 4. 試す

Actions → 「Claudeの案を毎朝作る」→ Run workflow（ブランチ main）。初めの `dry` は Claude を呼ばず、作る人数と上限の中で作れる見込みだけを出します。緑になれば準備はできています。`run` を選ぶとその場で作ります。今日の案がもうある人も作り直したいとき（目標を書き換えた直後など）は `again`。使う量は同じように上限で数えます。作り直した案は、今日もう決めた人には出ないので、勉強ホームの「＋ 追加」→「今日の案をもう一度出す」で出します（Claude は呼びません）。

## 止めたいとき

- 自分だけ：「毎朝自動でClaudeの案を受け取る」をオフ
- 全員：Variables の `CLAUDE_TOKEN_LIMIT` を消す（次の朝から Claude を呼ばない）か、Actions でワークフローを Disable にする
