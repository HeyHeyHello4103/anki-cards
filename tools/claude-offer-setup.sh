#!/usr/bin/env bash
# 毎朝の「Claudeの案」をサーバー側で作るための準備（docs/CLAUDE-OFFER.md）。
# Google Cloud の Cloud Shell で、Firebase と同じ Google アカウントで1回だけ動かす。何度動かしても同じ結果になる。
#   bash <(curl -fsSL https://raw.githubusercontent.com/HeyHeyHello4103/anki-cards/main/tools/claude-offer-setup.sh)
# 鍵は作らない。GitHub の入口（Workload Identity 連携のプール github・プロバイダ anki-cards）は、
# ルールの自動公開（docs/RULES.md）で作ったものをそのまま使う（HeyHeyHello4103/anki-cards の main からだけ入れる）。
set -u
P=anki-cards-81b14
NUM=860542568212        # このプロジェクトの番号（src/firebaseConfig.ts の messagingSenderId と同じ）
R=HeyHeyHello4103/anki-cards
SA=claude-offer@$P.iam.gserviceaccount.com
ng=0
step() { echo; echo "▶ $1"; }
ok() { echo "  → できました"; }
fail() { echo "  → うまくいきませんでした（上の英語の文をそのまま Claude に貼ってください）"; ng=1; }
exists() { echo "  → もうできています"; }
retry() { for i in 1 2 3; do "$@" && return 0; [ "$i" = 3 ] || { echo "  （少し待ってもう一度）"; sleep 10; }; done; return 1; }

gcloud config set project "$P" >/dev/null 2>&1

step "1/4 GitHub からの入口（ルールの自動公開で作ったもの）があるか見る"
if gcloud iam workload-identity-pools providers describe anki-cards --location=global --workload-identity-pool=github >/dev/null 2>&1; then exists
else echo "  → ありません。先に docs/RULES.md の準備（tools/rules-setup.sh）を動かしてください"; ng=1; fi

step "2/4 案を作るためだけのアカウント（claude-offer）を作る"
if gcloud iam service-accounts describe "$SA" >/dev/null 2>&1; then exists
else gcloud iam service-accounts create claude-offer --display-name="Claude offer (GitHub Actions)" && ok || fail; fi

step "3/4 そのアカウントに、Firestore のデータを読み書きする権限を付ける"
retry gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:$SA" --role=roles/datastore.user --condition=None --quiet >/dev/null && ok || fail

step "4/4 入ってきた GitHub（anki-cards の main）に、そのアカウントとして動くことを許す"
retry gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser --quiet \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$R" >/dev/null && ok || fail

echo
if [ "$ng" = 0 ]; then echo "✅ 準備が終わりました。Claude に「終わった」と伝えてください。"
else echo "⚠ うまくいかなかった所があります。上の文を Claude に貼ってください。"; fi
