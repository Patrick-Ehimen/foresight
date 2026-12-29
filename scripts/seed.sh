#!/usr/bin/env bash
# Creates the markets in markets.json. Safe to run again: it skips markets that
# exist. Run deploy.sh first. Settings are in common.sh.
#
# The chain stores only a hash of each market's question. The text goes to
# app/public/markets/<hash>.json, so the frontend can find it from the hash and
# check it by hashing the file.
set -euo pipefail
source "$(dirname "$0")/common.sh"

MARKETS=scripts/markets.json
METADATA_DIR=app/public/markets

cargo build --quiet -p foresight --example devnet

config=$(account_data "$(helper config-address)")
[ -n "$config" ] || die "no config on this cluster; run scripts/deploy.sh first"
mint=$(base64 -d <<<"$config" | helper config-mint)
mkdir -p "$METADATA_DIR"

# Read on fd 3, so commands in the loop can't consume the list.
while IFS= read -r market <&3; do
  id=$(jq -r .id <<<"$market")
  # The hash covers these exact bytes: compact, sorted keys, no newline.
  metadata=$(jq -cS .metadata <<<"$market")
  hash=$(printf %s "$metadata" | shasum -a 256 | cut -d ' ' -f 1)
  address=$(helper market-address "$wallet" "$id")
  echo "Market $id: $(jq -r .metadata.question <<<"$market")"

  existing=$(account_data "$address")
  if [ -n "$existing" ]; then
    [ "$(base64 -d <<<"$existing" | helper question-hash)" = "$hash" ] ||
      die "$address exists with different metadata. Markets can't be edited; use a new id."
    echo "  already exists: $address"
  else
    liquidity=$(jq '.liquidity * 1000000' <<<"$market")
    send create-market "$mint" "$id" "$hash" \
      "$(jq '.metadata.outcomes | length' <<<"$market")" \
      "$liquidity" "$(jq '.closeTime | fromdateiso8601' <<<"$market")"
    echo "  address: $address"
  fi
  printf %s "$metadata" >"$METADATA_DIR/$hash.json"
done 3< <(jq -c '.[]' "$MARKETS")
