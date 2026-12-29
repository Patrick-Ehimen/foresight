# Shared by deploy.sh and seed.sh. Source it; don't run it.
#
# Settings, all optional:
#   RPC_URL   cluster to use (default: devnet)
#   KEYPAIR   wallet that pays, and becomes admin and market creator
#             (default: ~/.config/solana/id.json)
# shellcheck shell=bash

cd "$(dirname "${BASH_SOURCE[0]}")/.."

RPC_URL=${RPC_URL:-https://api.devnet.solana.com}
KEYPAIR=${KEYPAIR:-$HOME/.config/solana/id.json}
MAINNET_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d
TOKEN_PROGRAM=TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA

die() {
  echo "error: $*" >&2
  exit 1
}

# rpc <method> <params JSON>: prints the result.
rpc() {
  local response
  response=$(jq -nc --arg method "$1" --argjson params "$2" \
    '{jsonrpc: "2.0", id: 1, $method, $params}' |
    curl -sS --fail-with-body --max-time 30 "$RPC_URL" \
      -H 'Content-Type: application/json' -d @-) || die "$1 failed: $response"
  jq -e 'has("error") | not' <<<"$response" >/dev/null ||
    die "$1 failed: $(jq -c .error <<<"$response")"
  jq -c .result <<<"$response"
}

# account_data <address>: prints the data as base64, or nothing if the account
# doesn't exist. The explicit exit matters: bash turns off `set -e` inside $(...),
# and a failed request must not look like a missing account.
account_data() {
  local result
  result=$(rpc getAccountInfo "[\"$1\", {\"encoding\": \"base64\", \"commitment\": \"confirmed\"}]") || exit
  jq -r '.value.data[0] // empty' <<<"$result"
}

helper() {
  target/debug/examples/devnet "$@"
}

# send <helper command> [args...]: signs, sends and confirms one transaction.
send() {
  local command=$1 blockhash transaction signature status
  shift
  blockhash=$(rpc getLatestBlockhash '[{"commitment": "confirmed"}]' | jq -r .value.blockhash)
  transaction=$(helper "$command" "$KEYPAIR" "$blockhash" "$@" | base64 | tr -d '\n')
  signature=$(rpc sendTransaction \
    "[\"$transaction\", {\"encoding\": \"base64\", \"preflightCommitment\": \"confirmed\"}]" | jq -r .)
  for _ in $(seq 60); do
    status=$(rpc getSignatureStatuses "[[\"$signature\"]]" | jq -c '.value[0]')
    if [ "$(jq -r '.err // empty' <<<"$status")" ]; then
      die "$command failed: $status (signature $signature)"
    fi
    case $(jq -r '.confirmationStatus // empty' <<<"$status") in
      confirmed | finalized)
        echo "  $command confirmed: $signature"
        return
        ;;
    esac
    sleep 1
  done
  die "$command was not confirmed in time; check $signature before retrying"
}

for tool in solana spl-token jq curl cargo; do
  command -v "$tool" >/dev/null || die "$tool is not installed"
done
[ -f "$KEYPAIR" ] || die "no wallet at $KEYPAIR. Create one with solana-keygen new, or set KEYPAIR."

# These scripts use a worthless test token, so they must never touch mainnet.
genesis=$(rpc getGenesisHash '[]' | jq -r .)
[ "$genesis" != "$MAINNET_GENESIS" ] || die "refusing to run against mainnet"

wallet=$(solana address --keypair "$KEYPAIR")
echo "Cluster: $RPC_URL"
echo "Wallet:  $wallet ($(solana balance "$wallet" --url "$RPC_URL"))"
