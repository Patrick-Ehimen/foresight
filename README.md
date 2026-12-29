# Foresight

An on-chain prediction market on Solana, with a fast, minimal trading frontend.

**Try it: [foresight-flax-ten.vercel.app](https://foresight-flax-ten.vercel.app)**. It runs on Solana devnet, so you need a wallet set to devnet and a little free SOL from [faucet.solana.com](https://faucet.solana.com). The app gives you test USDC to trade with; it has no value.

People create binary or multi-outcome markets and trade outcome tokens against an automated market maker. When a market resolves, holders of the winning outcome get paid. Resolution is optimistic: someone proposes the answer and posts a bond, anyone can dispute it within a set window, and the market finalizes once the window closes or the dispute is settled.

> **Status: works end to end on devnet.** You can create, trade, resolve and redeem event markets in the app. Markets that settle from a Pyth price feed are next. See [Roadmap](#roadmap).

## Live on devnet

| What | Address |
| --- | --- |
| Program | [`FttemToEFab8UokB75Hi3LXSfMTRArpRJT9HTFBzWAEj`](https://explorer.solana.com/address/FttemToEFab8UokB75Hi3LXSfMTRArpRJT9HTFBzWAEj?cluster=devnet) |
| Config | [`3D1MRb5qaBhW6muQyat2JAcSwEjhg1ZMCa3eHzanPSsK`](https://explorer.solana.com/address/3D1MRb5qaBhW6muQyat2JAcSwEjhg1ZMCa3eHzanPSsK?cluster=devnet) |
| Test collateral token | [`2HrdejkAJHVvLiX9Qz6wZD8rkMJFYHwLyxqJcjoVDcr2`](https://explorer.solana.com/address/2HrdejkAJHVvLiX9Qz6wZD8rkMJFYHwLyxqJcjoVDcr2?cluster=devnet) |
| Admin, treasury and arbiter | [`4iWavh1R6hH1xiYB6CpcBgo4qNexuYLBXGGDtz64VHck`](https://explorer.solana.com/address/4iWavh1R6hH1xiYB6CpcBgo4qNexuYLBXGGDtz64VHck?cluster=devnet) |
| Market 1: Will SOL trade above $300 on March 31, 2027? | [`3Hty7UqXcWooBxPsnBggoR8Dd7j9UmRvxYVBUAfYWKo9`](https://explorer.solana.com/address/3Hty7UqXcWooBxPsnBggoR8Dd7j9UmRvxYVBUAfYWKo9?cluster=devnet) |
| Market 2: Will BTC trade above $150,000 on June 30, 2027? | [`ANUpFm2EcXJ7fLjgYNWwQtb1VN7vmheM1vwbP59FMJpv`](https://explorer.solana.com/address/ANUpFm2EcXJ7fLjgYNWwQtb1VN7vmheM1vwbP59FMJpv?cluster=devnet) |
| Market 3: Which country's club will win the 2026–27 UEFA Champions League? | [`2Jj3uTSVSEyCxdQfNkznqTd8VKym3Z8VKxHU5FrUF4Sv`](https://explorer.solana.com/address/2Jj3uTSVSEyCxdQfNkznqTd8VKym3Z8VKxHU5FrUF4Sv?cluster=devnet) |
| Market 4: Will the Fed cut interest rates in the first half of 2027? | [`CfrtpYwW8WA3p6Yr2EwkNjRLmniijLtZaqmvM5CPNKWZ`](https://explorer.solana.com/address/CfrtpYwW8WA3p6Yr2EwkNjRLmniijLtZaqmvM5CPNKWZ?cluster=devnet) |

The same addresses are in [deployments/devnet.json](deployments/devnet.json) for code to read.

## How it works

### Market lifecycle

```
create_market → buy / sell → close_market → propose_outcome ─┬─ (no dispute) ─────────────────→ finalize → redeem
                                                              └─ dispute → settle_dispute ──→ finalize → redeem
                                    cancel_market (invalid market) → redeem an equal share
```

| Instruction | What it does |
| --- | --- |
| `create_market` | Creates the market, its outcome mints (Token-2022) and collateral vault. The creator seeds liquidity. |
| `buy` / `sell` | Prices the trade with the AMM, moves collateral, and mints or burns outcome tokens. Every trade has slippage and deadline limits. |
| `close_market` | After the close time, trading stops. |
| `propose_outcome` | Anyone posts the answer with a bond, which starts the dispute window. |
| `dispute` | Within the window, a challenger posts a matching bond and the question goes to the arbiter (an admin multisig in v1). |
| `settle_dispute` | The arbiter rules. The losing side's bond goes to the winner, minus a fee. If the arbiter rules the market invalid, both bonds are refunded and the market can only be cancelled. |
| `expire_dispute` | If the arbiter doesn't rule within 7 days, anyone can void the market. Both bonds are refunded. |
| `finalize` | Marks the market Resolved, after an undisputed window or a settled dispute. |
| `redeem` | Holders burn winning tokens for collateral. |
| `cancel_market` | For invalid markets. Every outcome token can then be redeemed for an equal share: 1/n of a collateral token, for n outcomes. |
| `withdraw_liquidity` | Once the market is resolved or cancelled, the creator takes back whatever token holders aren't owed. |

### Pricing

Markets use the **logarithmic market scoring rule (LMSR)**, which supports any number of outcomes and always has liquidity. A constant-product maker (CPMM) is an option for binary markets.

All on-chain math is fixed point (`u128` with 64 fractional bits), with no floats. A binary scale is less readable than the usual 1e18, but rescaling a product becomes a bit shift instead of a slow 128-bit division, and each step is about 18 times more precise. The `exp` and `ln` approximations have documented error bounds, and property tests check two invariants:

- The outcome prices add up to 1, within a set tolerance.
- The vault always holds enough collateral to cover the worst-case payout.

### Collateral

Every market, bond and payout uses one token, set when the `Config` is created and never changed, because existing vaults hold it. It must be a classic SPL Token mint with 6 decimals, such as USDC. Token-2022 mints are rejected: extensions like transfer fees could leave a vault holding less than it owes. Outcome tokens do use Token-2022, since the program controls those mints.

One risk is accepted: an issuer that can freeze accounts, as USDC's can, could freeze a vault and block its payouts. Rejecting such mints would rule out USDC.

### Resolution

- **Event markets** use the optimistic propose → dispute → settle flow above. Bond sizes and dispute windows have limits set in the global `Config`.
- **Price markets** read a Pyth feed at close time. Stale or low-confidence prices are rejected.
- A market can't be finalized twice, and a token can't be redeemed twice.

### Accounts

Every account is a PDA derived from stable seeds (for example `["market", creator, market_id]`), and its bump is stored.

| Account | Holds |
| --- | --- |
| `Config` | Admin, fee (bps), default bond size, default dispute window, treasury, collateral mint |
| `Market` | Creator, question hash, outcome mints, vault, AMM state, status, close time, resolution data |
| `Proposal` | Proposer, proposed outcome, bond, dispute deadline |
| `Dispute` | Disputer, bond, creation time, ruling deadline |

## Stack

| Layer | Tools |
| --- | --- |
| Program | Rust 1.89, Anchor 1.2, Token-2022, Pyth |
| Tests | LiteSVM, property and invariant tests |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Solana wallet adapter |
| Tooling | Solana CLI, Anchor CLI, pnpm, GitHub Actions |

## Repo layout

```
foresight/
├── Anchor.toml
├── programs/
│   ├── foresight/        # Anchor program
│   │   ├── src/
│   │   ├── examples/     # builds the transactions the scripts send
│   │   └── tests/        # LiteSVM tests
│   └── mock_pyth/        # test-only Pyth price mock (never deployed to mainnet)
├── deployments/          # deployed addresses, by cluster
├── scripts/              # deploy to devnet and seed markets
└── app/                  # Next.js frontend
```

## Getting started

### Prerequisites

- [Rust](https://rustup.rs) (the toolchain version is pinned in `rust-toolchain.toml`)
- [Solana CLI](https://solana.com/docs/intro/installation) and [Anchor CLI](https://www.anchor-lang.com/docs/installation)
- Node.js and [pnpm](https://pnpm.io)

### Program

```bash
anchor build
cargo test        # runs the LiteSVM tests
```

### Deploy to devnet

You also need `jq`, and a wallet with about 4 devnet SOL.

```bash
solana-keygen new                                       # skip if you have a wallet
solana airdrop 2 --url devnet                           # or use https://faucet.solana.com
scripts/deploy.sh                                       # program, test collateral token, config
scripts/seed.sh                                         # the markets in scripts/markets.json
scripts/fund-faucet.sh                                  # stock for the app's "Get test USDC" button
```

Both scripts can be run again: deploying upgrades the program, and seeding skips markets that exist. Set `KEYPAIR` to use another wallet, or `RPC_URL=http://127.0.0.1:8899` to use a local `solana-test-validator`. They refuse to run against mainnet.

The first deploy needs the program keypair, `target/deploy/foresight-keypair.json`. It isn't in git, so back it up. To deploy your own copy, run `anchor keys sync` first to switch to your own program address.

The chain stores only a hash of each question. `seed.sh` writes the text to `app/public/markets/<hash>.json`, so a client can look it up by hash and verify it. The hash covers the file's exact bytes, so don't reformat those files.

Markets made on the app's Create page have no such file. Their text goes into the creating transaction as an SPL Memo, and the client checks it against the hash the same way. Reading it back depends on the RPC still serving that transaction.

### Frontend

```bash
cd app
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # checks price quotes against the program's
```

It uses the public devnet RPC, which is rate limited. Set `NEXT_PUBLIC_RPC_URL` to use another.

The "Get test USDC" button gives a wallet 1,000 test tokens when it holds less than 100. The server signs for a separate faucet wallet that can't create tokens, only give away what `scripts/fund-faucet.sh` sends it. The script saves that wallet's key as `FAUCET_KEYPAIR` in `app/.env.local`, which git ignores. When hosting the app, set the same variable as a server secret, and never with a `NEXT_PUBLIC_` prefix. Without it the button reports that the faucet isn't set up.

After changing the program, run `anchor build`, then `pnpm sync` to update the app's copies. CI fails if they are out of date.

## Roadmap

- [x] Scaffold the Anchor workspace and the Next.js app
- [x] CI: build and test on every push
- [x] `Config` and `Market` accounts, and `create_market`
- [x] Fixed-point math and LMSR, with property tests
- [x] `buy` and `sell` with slippage checks
- [x] Close, propose, dispute, settle and finalize, with full lifecycle tests
- [x] `redeem`, `cancel_market` and creator withdrawals
- [x] Frontend: markets list, market detail and trading on devnet
- [x] Frontend: portfolio, resolution and create screens
- [ ] Pyth-based markets
- [x] Devnet deploy and hosted app
- [ ] Architecture diagram and demo video

## Security

Planned checks:

- Owner, seed and signer checks on every account, using Anchor constraints.
- Checked arithmetic everywhere, with custom errors.
- Bond and window values bounded by `Config`.
- Accounts reloaded after any CPI that changes shared state.
- An event emitted for every state change.

The program is unaudited. Don't use it with real funds.

## License

[MIT](LICENSE)
