#!/usr/bin/env bash
# Firestore のルールを Firebase Rules API で公開する（.github/workflows/rules.yml から呼ぶ。docs/RULES.md）。
#   rules-deploy.sh check    … 公開中のルールと firestore.rules の違いを出し、文法を確かめるだけ（何も変えない）
#   rules-deploy.sh publish  … 上に加えて、firestore.rules を新しいルールとして公開し、公開されたことを読み直して確かめる
# 環境変数：TOKEN（Google Cloud のアクセストークン）、PROJECT（Firebase のプロジェクトID）。
# firebase-tools は使わない（ルールの公開に要らない権限や機能の確認を求めることがあるため）。要る権限は「Firebase Rules 管理者」だけ。
set -euo pipefail

MODE=${1:?check か publish を指定}
: "${TOKEN:?}" "${PROJECT:?}"
API_BASE=${API_BASE:-https://firebaserules.googleapis.com/v1}
API="$API_BASE/projects/$PROJECT"
RELEASE="projects/$PROJECT/releases/cloud.firestore"   # 既定のデータベース (default) のルール
FILE=${RULES_FILE:-firestore.rules}
TMP=${RUNNER_TEMP:-$(mktemp -d)}
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/stdout}

say() { echo "$*" | tee -a "$SUMMARY"; }

# call メソッド URL [本文のファイル] → 応答の本文を標準出力へ。2xx 以外は理由を出して止まる
call() {
  local method=$1 url=$2 body=${3:-} out="$TMP/resp.json" code
  local args=(-sS -o "$out" -w '%{http_code}' -X "$method" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json')
  [ -n "$body" ] && args+=(--data-binary "@$body")
  code=$(curl "${args[@]}" "$url") || { echo "::error::$method $url に接続できませんでした" >&2; return 1; }
  if [ "${code:0:1}" != 2 ]; then
    echo "::error::$method ${url#"$API_BASE"} が HTTP $code で失敗しました" >&2
    cat "$out" >&2
    return 1
  fi
  cat "$out"
}

# 1. 今公開されているルールを読む
call GET "$API_BASE/$RELEASE" > "$TMP/release.json"
LIVE_NAME=$(jq -r '.rulesetName' "$TMP/release.json")
call GET "$API_BASE/$LIVE_NAME" | jq -j '[.source.files[].content] | join("\n")' > "$TMP/live.rules"

# 2. main の firestore.rules との違いを書く
if diff -q "$TMP/live.rules" "$FILE" >/dev/null; then
  say "公開中のルールと \`$FILE\` は同じです。"
  SAME=1
else
  SAME=0
  say "公開中のルール（-）と \`$FILE\`（+）の違い："
  { echo '```diff'; diff -u --label 公開中 --label "$FILE" "$TMP/live.rules" "$FILE" || true; echo '```'; } | tee -a "$SUMMARY"
fi

jq -n --rawfile c "$FILE" '{source: {files: [{name: "firestore.rules", content: $c}]}}' > "$TMP/source.json"

if [ "$MODE" = check ]; then
  # 3. 文法だけ確かめる（保存も公開もしない）
  call POST "$API:test" "$TMP/source.json" > "$TMP/test.json"
  ISSUES=$(jq '[.issues // [] | .[] | select(.severity == "ERROR")] | length' "$TMP/test.json")
  if [ "$ISSUES" != 0 ]; then
    say "\`$FILE\` に文法の誤りがあります："
    jq -r '.issues[] | "- \(.severity) \(.sourcePosition.line // "?")行目: \(.description)"' "$TMP/test.json" | tee -a "$SUMMARY"
    exit 1
  fi
  say "確かめるだけなので、公開はしていません（Google Cloud に入れること・ルールを読めること・文法を確かめました）。"
  exit 0
fi

[ "$MODE" = publish ] || { echo "::error::check か publish を指定してください"; exit 2; }

if [ "$SAME" = 1 ]; then
  say "同じなので、公開し直しはしません。"
  exit 0
fi

# 3. 新しいルールを作る（ここで文法が確かめられ、誤りがあれば止まる）
call POST "$API/rulesets" "$TMP/source.json" > "$TMP/ruleset.json"
NEW_NAME=$(jq -r '.name' "$TMP/ruleset.json")

# 4. それを公開中のルールにする
jq -n --arg n "$RELEASE" --arg r "$NEW_NAME" '{release: {name: $n, rulesetName: $r}}' > "$TMP/release-body.json"
call PATCH "$API_BASE/$RELEASE" "$TMP/release-body.json" > /dev/null

# 5. 読み直して確かめる
NOW=$(call GET "$API_BASE/$RELEASE" | jq -r '.rulesetName')
if [ "$NOW" != "$NEW_NAME" ]; then
  echo "::error::公開したはずのルールになっていません（今: $NOW）"
  exit 1
fi
say "\`$FILE\`（$(git rev-parse --short HEAD 2>/dev/null || echo '?')）を Firebase に公開しました。"
