#!/usr/bin/env bash
# Firestore のルールを、PR をマージしたら自動で公開するための準備（docs/RULES.md）。
# Google Cloud の Cloud Shell で、Firebase と同じ Google アカウントで1回だけ動かす。何度動かしても同じ結果になる。
#   bash <(curl -fsSL https://raw.githubusercontent.com/HeyHeyHello4103/anki-cards/main/tools/rules-setup.sh)
# 鍵は作らない。GitHub の HeyHeyHello4103/anki-cards の main からだけ、ルールの公開だけを許す（Workload Identity 連携）。
set -u
P=anki-cards-81b14
NUM=860542568212        # このプロジェクトの番号（src/firebaseConfig.ts の messagingSenderId と同じ）
R=HeyHeyHello4103/anki-cards
OWNER_ID=349654292      # 持ち主の GitHub のアカウントの番号（同じ名前のリポジトリを別の人が作っても入れないように）
SA=firestore-rules-deploy@$P.iam.gserviceaccount.com
ng=0
step() { echo; echo "▶ $1"; }
ok() { echo "  → できました"; }
fail() { echo "  → うまくいきませんでした（上の英語の文をそのまま Claude に貼ってください）"; ng=1; }
exists() { echo "  → もうできています"; }
# 作ったばかりのものは、すぐには見えないことがあるので、10秒おいて3回まで試す
retry() { for i in 1 2 3; do "$@" && return 0; [ "$i" = 3 ] || { echo "  （少し待ってもう一度）"; sleep 10; }; done; return 1; }

gcloud config set project "$P" >/dev/null 2>&1

step "1/6 使う機能を有効にする"
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com && ok || fail

step "2/6 ルールを公開するためだけのアカウント（firestore-rules-deploy）を作る"
if gcloud iam service-accounts describe "$SA" >/dev/null 2>&1; then exists
else gcloud iam service-accounts create firestore-rules-deploy --display-name="Firestore rules deploy (GitHub Actions)" && ok || fail; fi

step "3/6 そのアカウントに、ルールの公開だけの権限を付ける"
retry gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:$SA" --role=roles/firebaserules.admin --condition=None --quiet >/dev/null &&
  retry gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:$SA" --role=roles/serviceusage.serviceUsageConsumer --condition=None --quiet >/dev/null && ok || fail

step "4/6 GitHub から入るための入口（github）を作る"
if gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1; then exists
else gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions" && ok || fail; fi

step "5/6 anki-cards の main からだけ入れるようにする"
if gcloud iam workload-identity-pools providers describe anki-cards --location=global --workload-identity-pool=github >/dev/null 2>&1; then exists
else gcloud iam workload-identity-pools providers create-oidc anki-cards --location=global --workload-identity-pool=github \
    --display-name="anki-cards" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository_owner_id=='$OWNER_ID' && assertion.repository=='$R' && assertion.ref=='refs/heads/main'" && ok || fail; fi

step "6/6 入ってきた GitHub に、そのアカウントとして動くことを許す"
retry gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser --quiet \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$R" >/dev/null && ok || fail

echo
if [ "$ng" = 0 ]; then echo "✅ 準備が終わりました。GitHub で PR をマージしてください。"
else echo "⚠ うまくいかなかった所があります。上の文を Claude に貼ってください。"; fi
