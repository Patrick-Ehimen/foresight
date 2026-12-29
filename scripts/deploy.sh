#!/usr/bin/env bash
# Builds and deploys the program, then creates a test collateral token and the
# global config. Safe to run again: it upgrades the program and leaves an
# existing config alone.
#
# Settings, besides those in common.sh:
#   COLLATERAL_MINT   use this mint (classic SPL Token, 6 decimals) instead of
#                     creating a test token
set -euo pipefail
source "$(dirname "$0")/common.sh"

# Low enough to demo a whole market in minutes. Amounts are in base units (6
# decimals).
FEE_BPS=100
BOND=50000000         # 50 tokens
DISPUTE_WINDOW=300    # 5 minutes
TEST_TOKENS=1000000   # whole tokens minted to the wallet

PROGRAM_KEYPAIR=target/deploy/foresight-keypair.json

echo "Building..."
anchor build
cargo build --quiet -p foresight --example devnet

program=$(helper program-address)
[ "$(solana address --keypair "$PROGRAM_KEYPAIR")" = "$program" ] ||
  die "$PROGRAM_KEYPAIR doesn't match declare_id! ($program)"

echo "Deploying $program..."
solana program deploy target/deploy/foresight.so \
  --program-id "$PROGRAM_KEYPAIR" --keypair "$KEYPAIR" --url "$RPC_URL" --commitment confirmed

config=$(helper config-address)
data=$(account_data "$config")
if [ -n "$data" ]; then
  echo "Config $config already exists; leaving it unchanged."
  echo "Collateral mint: $(base64 -d <<<"$data" | helper config-mint)"
  exit
fi

mint=${COLLATERAL_MINT:-}
if [ -z "$mint" ]; then
  echo "Creating a test collateral token..."
  token=(spl-token --url "$RPC_URL" --program-id "$TOKEN_PROGRAM")
  mint=$("${token[@]}" create-token --decimals 6 --fee-payer "$KEYPAIR" \
    --mint-authority "$wallet" --output json | jq -r .commandOutput.address)
  "${token[@]}" create-account "$mint" --owner "$wallet" --fee-payer "$KEYPAIR" >/dev/null
  "${token[@]}" mint "$mint" "$TEST_TOKENS" --recipient-owner "$wallet" \
    --mint-authority "$KEYPAIR" --fee-payer "$KEYPAIR" >/dev/null
  # Printed now so a failure below doesn't lose it: rerun with COLLATERAL_MINT.
  echo "  Mint: $mint"
fi

echo "Creating config $config..."
send init-config "$mint" "$FEE_BPS" "$BOND" "$DISPUTE_WINDOW"
echo "Done. Collateral mint: $mint"
