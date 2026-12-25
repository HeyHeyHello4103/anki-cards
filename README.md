# 暗記カード（勉強ホーム）

大学受験向けの暗記カードサイトです。登録した人だけが使えます。

サイトのトップ（`#/`）は「勉強ホーム」で、同じログイン・同じ利用者の名簿を使うページへの入口です（`src/pages/Portal.tsx`）。

- 和文英訳 復習カード（`wabun/`）
- 地理 一問一答カード（`chiri/`。[docs/CHIRI.md](docs/CHIRI.md)）
- 古文単語330 復習カード（`kobun330/`。[docs/KOBUN330.md](docs/KOBUN330.md)）
- 共通テスト 一問一答カード（`ichimon/`。過去問演習の判断の根拠から作った一問一答。試作のあいだは管理者だけ。[docs/ICHIMON.md](docs/ICHIMON.md)）
- まちがいカード（`#/machigai`。共通テスト過去問演習で×を付けた判断の根拠から AI が下書きを作り、確かめて追加する。[docs/MACHIGAI.md](docs/MACHIGAI.md)）
- 過去問セット（`#/sets`。受験の羅針盤の問題から、範囲を選んで自分の演習セットを作る。[docs/KAKOSET.md](docs/KAKOSET.md)）
- 共通テスト過去問演習（[kyotsu-kakomon](https://github.com/HeyHeyHello4103/kyotsu-kakomon)。`../kyotsu-kakomon/`）

入口の上には「今日やること」が出ます。過去問セット・暗記カード・まちがいカードの記録から、やった分に自動で済みの印が付きます（[docs/TODAY.md](docs/TODAY.md)）。オンにした人には、持ち主の組織の Claude API で毎朝の案も届きます（[docs/CLAUDE-OFFER.md](docs/CLAUDE-OFFER.md)）。

入口を長押しすると、並べ替え（そのまま動かす）と名前の変更・非表示（指を離すと出るメニュー）ができます。非表示にした入口は、入口の下の「非表示の一覧」から戻せます。自分の画面だけに効き、アカウントに保存します（`users/{uid}/home/layout`。`src/lib/homeLayout.ts`）。
いちばん下の「要望を送る」で、サイトへの要望を送れます。届いた要望は自動では直さず、毎朝 AI が持ち主に1件ずつ確かめてから対応します（[docs/YOUBOU.md](docs/YOUBOU.md)）。
暗記カード本体（セット一覧・統計・設定）はメニューに出していません。`#/cards` などで開けば今までどおり使え、カードと記録も残っています。
管理画面は「利用者」「学習状況」「旧暗記カード」の3つです（`src/pages/AdminApp.tsx`。暗記カード本体のデータは読まずに開く。2026-12-22）。学習状況はホームを開いた時刻と共通テスト過去問演習の最後の時刻を出し、共通テスト過去問演習だけを使った人も含めて今日使った人数を数えます（`src/lib/activity.ts`。共通テスト過去問演習の時刻は firestore.rules の `/{path=**}/kakomon_home` で管理者がまとめて1回で読み、ホームを開いた時刻は読めた人から出す）。名前を押すと、その人の今日やること・毎朝の案の数、今日やることの済み・未、直近14日のリスト、共通テスト過去問演習の解いた回・途中の回、過去問セットの記録が開きます（読むだけ。`src/pages/AdminUser.tsx`・`src/lib/userDetail.ts`）。「画面を見る」を押すと、そのタブがその人の勉強ホームになり、カードのページや共通テスト過去問演習もその人の記録で開けます（見るだけモード。Firestore には一切書かない。[docs/SPECTATE.md](docs/SPECTATE.md)）。暗記カード本体のデータは「旧暗記カード」で、バックアップ（`users/{uid}/oldcards/`）を取って読み直してから消せ、そこから元に戻せます（本人の希望・2026-12-12。`src/lib/oldCards.ts`）。開いたときは枚数とバックアップの日時だけを読み、中身はバックアップを取る・消す・戻す・保存するときと、「取り込み・編集」を開いたときに読みます（2026-12-22）。
ホーム画面に追加したアイコンは、範囲（manifest の `scope`）をサイト全体（`/`）にしているので、3つのページを同じ画面の中で行き来できます。

以下は暗記カード本体の説明です。


- カードをめくって「もう一度／あいまい／覚えた」で自己採点
- 間隔反復で次に出題する日を自動で決定（覚えた：1日→3日→8日→20日…、忘れたら10分後に覚え直して途中から再開）。入試日の前日までに必ず復習が回るよう調整
- 学習カレンダー・科目別の定着率・今後の復習予定・苦手カードを表示
- 数式（KaTeX）と化学式（mhchem）に対応
- スマホのホーム画面に追加でき、電波がない場所でも学習を続けられる
- 学習はセットごと。セットを開いたら区分（例：第1問〜第6問）で絞り込める
- 利用者ごとに、使うセットと重要度（A・B・C）を選べる
- 管理者はCSVでカードを取り込み、管理画面でセット・区分・カードを直接直せる。利用者の登録（メールアドレスか招待コード）と学習状況の確認もできる

公開までの準備とCSVの形式は [docs/SETUP.md](docs/SETUP.md) を見てください。
見た目（色・書体・文字の段・角丸・ボタン・言葉）の決まりは、共通テスト過去問演習と共通で [docs/DESIGN.md](docs/DESIGN.md) にあります。

和文英訳 復習カード（`wabun/`。和文英訳・英熟語・英単語の復習カード）は別のページです。[docs/WABUN.md](docs/WABUN.md) を見てください。
地理 一問一答カード（`chiri/`。地理プリント一問一答・生産品の特徴・国の特徴・統計の指標）も別のページです。[docs/CHIRI.md](docs/CHIRI.md) を見てください。
古文単語330 復習カード（`kobun330/`。単語・例文・付録）も別のページです。[docs/KOBUN330.md](docs/KOBUN330.md) を見てください。

## 構成

| 役割 | 使っているもの |
|---|---|
| 画面 | React + TypeScript（Vite） |
| 公開 | GitHub Pages（`main` に push すると GitHub Actions で自動公開） |
| ログイン | Firebase Authentication（Google・メール/パスワード） |
| データ | Cloud Firestore（アクセス制御は `firestore.rules`） |
| 復習の計算 | `src/lib/scheduler.ts`（易しさ係数で間隔を伸ばす方式） |

Firestore のデータの置き方：

| パス | 中身 |
|---|---|
| `members/{メールアドレス}` | 利用者の名簿（`role`: `admin` / `member`。同じ人の別のアカウントは管理者がまとめ、同じ `person` を書く。`src/lib/people.ts`） |
| `invites/{招待コード}` | 招待コード（管理者が作る。コードを知っている人は自分を利用者として登録できる） |
| `catalog/main` | 科目・単元の一覧と枚数 |
| `cards/{チャンクID}` | カード本体（1ドキュメントに最大800枚）。カードは科目・セット・区分を持つ |
| `users/{uid}` | 設定・日ごとの回答数・管理者向けの概要 |
| `users/{uid}/states/{チャンクID}` | カードごとの学習状態 |
| `users/{uid}/wabun/…` | 和文英訳 復習カードの学習記録など（[docs/WABUN.md](docs/WABUN.md)） |
| `users/{uid}/chiri/…` | 地理 一問一答カードの学習記録など（[docs/CHIRI.md](docs/CHIRI.md)） |
| `users/{uid}/kobun330/…` | 古文単語330 復習カードの学習記録（[docs/KOBUN330.md](docs/KOBUN330.md)） |
| `users/{uid}/ichimon/…` | 共通テスト 一問一答カードの学習記録（[docs/ICHIMON.md](docs/ICHIMON.md)） |
| `users/{uid}/today/{学習日}` | 勉強ホームの「今日やること」（[docs/TODAY.md](docs/TODAY.md)） |
| `users/{uid}/home/offer`・`users/{uid}/inbox/{合言葉}` | 「今日やること」の朝の案の合言葉と、毎朝の Claude が書く案（[docs/TODAY.md](docs/TODAY.md)） |
| `stats/claude-offer` | 毎朝の「Claudeの案」をサーバー側で作ったときのトークンの数え（[docs/CLAUDE-OFFER.md](docs/CLAUDE-OFFER.md)。管理者だけが読む） |
| `users/{uid}/{wabun\|kobun330\|chiri}/today` | 暗記カードの各ページが書く、今日の復習の残り（[docs/TODAY.md](docs/TODAY.md)） |
| `users/{uid}/home/layout` | 勉強ホームの入口の並びと名前（本人だけに効く。`src/lib/homeLayout.ts`） |
| `users/{uid}/mcard/main` | まちがいカードの依頼とカード（[docs/MACHIGAI.md](docs/MACHIGAI.md)） |
| `card_req/{id}` | まちがいカードの下書きの依頼（だれでも読める。名前などは入れない） |
| `users/{uid}/kakoset/{セットの id}` | 過去問セット（問題の一覧・点数の記録。[docs/KAKOSET.md](docs/KAKOSET.md)） |
| `youbou/{id}` | 勉強ホームの「要望を送る」の要望（だれでも読める。名前などは入れない。[docs/YOUBOU.md](docs/YOUBOU.md)） |

書き込み回数を抑えるため、回答は5枚ごと（または20秒後・画面を離れたとき）にまとめて保存します。

## 開発

```bash
npm ci
npm test          # 計算部分のテスト
npm run build     # 型チェックと本番ビルド
```

Firebase のエミュレーターで動かす場合：

```bash
npx firebase-tools emulators:start --only auth,firestore --project demo-anki
VITE_USE_EMULATOR=1 npm run dev
```
