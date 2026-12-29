#!/usr/bin/env bash
# Gives the app's "Get test USDC" button tokens to hand out. Creates the faucet
# wallet on the first run; run again to top it up. The faucet has its own key,
# because the app's server holds it: it can only give away what is sent here.
#
# Settings, besides those in common.sh:
#   AMOUNT     whole test tokens to add
#   ENV_FILE   where the app reads the faucet's key from
set -euo pipefail
source "$(dirname "$0")/common.sh"

AMOUNT=${AMOUNT:-100000}
ENV_FILE=${ENV_FILE:-app/.env.local}

cargo build --quiet -p foresight --example devnet
data=$(account_data "$(helper config-address)")
[ -n "$data" ] || die "the program has no config here; run scripts/deploy.sh first"
mint=$(base64 -d <<<"$data" | helper config-mint)

if ! grep -qs '^FAUCET_KEYPAIR=' "$ENV_FILE"; then
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  solana-keygen new --silent --no-bip39-passphrase --outfile "$dir/key.json" >/dev/null
  (
    umask 077
    printf 'FAUCET_KEYPAIR=%s\n' "$(cat "$dir/key.json")" >>"$ENV_FILE"
  )
  echo "Saved a new faucet key to $ENV_FILE. Keep it out of git."
fi

faucet=$(solana address --keypair <(sed -n 's/^FAUCET_KEYPAIR=//p' "$ENV_FILE"))
echo "Sending $AMOUNT test tokens to the faucet, $faucet..."
spl-token --url "$RPC_URL" --program-id "$TOKEN_PROGRAM" transfer "$mint" "$AMOUNT" "$faucet" \
  --fund-recipient --allow-unfunded-recipient --owner "$KEYPAIR" --fee-payer "$KEYPAIR" >/dev/null
echo "Done."
