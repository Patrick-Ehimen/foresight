# Foresight

On-chain prediction market on Solana with a clean, fast trading frontend. A portfolio project meant to show senior-level Solana program design (pricing math, PDAs, CPIs, oracle and dispute design, invariant testing) plus a polished UI.

## Goal

People create binary or multi-outcome markets, trade Yes/No (or outcome) tokens against an automated market maker, and get paid out once the market resolves. Resolution is optimistic: someone proposes the answer with a bond, others can dispute within a window, and the market finalizes when the window closes or a dispute is settled.

Success looks like:
- A program deployed to devnet with full test coverage of the market lifecycle.
- A frontend where a reviewer can connect a wallet, trade, propose, dispute and redeem in a few minutes.
- A README that explains the design choices and trade-offs clearly.

## Stack

**Program**
- Rust, Anchor (latest stable)
- Token-2022 for outcome token mints
- Pyth for price feeds on price-based markets
- Fixed-point math (no floats on-chain)

**Tests**
- LiteSVM for fast unit and integration tests (or Surfpool for mainnet-fork style tests)
- Property and invariant tests on the pricing math

**Frontend**
- Next.js (App Router), TypeScript
- Solana wallet adapter
- Anchor TypeScript client generated from the IDL
- Tailwind CSS for styling
- A lightweight chart library for price history

**Tooling**
- Solana CLI, Anchor CLI
- pnpm for the frontend
- GitHub Actions for build and test on push

## Repo layout

```
foresight/
├── Anchor.toml
├── Cargo.toml
├── programs/
│   ├── foresight/             # Anchor program (crate name: foresight)
│   │   ├── src/
│   │   │   ├── lib.rs
│   │   │   ├── state/         # market.rs, position.rs, config.rs
│   │   │   ├── instructions/  # one file per instruction
│   │   │   ├── math/          # lmsr.rs, fixed_point.rs
│   │   │   ├── error.rs
│   │   │   └── events.rs
│   │   └── tests/             # LiteSVM tests (run with `cargo test`)
│   └── mock_pyth/             # test-only program that writes controllable Pyth-style prices
├── app/                       # Next.js frontend
│   ├── app/                   # routes: /, /market/[id], /resolve/[id]
│   ├── components/            # MarketCard, TradePanel, PriceChart, DisputePanel
│   ├── hooks/                 # useProgram, useMarket, usePosition
│   ├── lib/                   # anchor client, PDA helpers, Pyth helpers
│   └── idl/                   # generated IDL and types
├── scripts/                   # deploy, seed markets
└── README.md
```

## Program design

### Accounts
- `Config`: admin, fee basis points, default bond size, default dispute window, treasury.
- `Market`: creator, question metadata hash, outcome count, outcome mints, collateral vault, AMM state (liquidity parameter, quantities per outcome), status, close time, resolution data.
- `Position` (optional, if tracking beyond token balances): owner, market, cost basis.
- `Proposal`: proposer, proposed outcome, bond amount, proposed_at, dispute deadline.
- `Dispute`: disputer, bond amount, created_at, status.

All accounts are PDAs seeded from stable values (for example `["market", creator, market_id]`). Store bumps.

### Market lifecycle
1. `create_market`: init market, mints and vault; creator seeds liquidity.
2. `buy` / `sell`: price from the AMM, transfer collateral, mint or burn outcome tokens. Enforce slippage limits.
3. `close_market`: after close time, trading stops.
4. `propose_outcome`: anyone posts the answer with a bond; starts the dispute window.
5. `dispute`: within the window, post a matching bond; escalate to the arbiter (admin multisig in v1).
6. `settle_dispute`: arbiter rules; the losing side's bond goes to the winner, minus a fee.
7. `finalize`: after the window with no dispute, or after settlement; market becomes Resolved.
8. `redeem`: holders burn winning tokens for collateral.
9. `cancel_market` (edge case): if invalid, refund pro rata.

### Pricing
- Start with LMSR (logarithmic market scoring rule) for multi-outcome support; CPMM as an alternative for binary.
- All math in fixed point (for example u128 with 1e18 scale). Use a well-tested exp/ln approximation and document error bounds.
- Invariant: sum of outcome prices = 1 (within tolerance).
- Invariant: vault collateral always covers the worst-case payout.

### Resolution
- Price-based markets read Pyth at close time; reject stale or low-confidence prices.
- Event markets use the optimistic proposal and dispute flow.
- Make it impossible to finalize or redeem twice.

### Security checklist
- Every account has owner, seed and signer checks (Anchor constraints).
- No unchecked arithmetic; use checked ops and return custom errors.
- Slippage and deadline params on every trade.
- Bond and window values bounded by `Config`.
- Reentrancy is not a Solana concern, but CPI ordering and account reloads are: reload after CPIs that mutate shared accounts.
- Emit events for every state change.

## Frontend

### Screens
1. **Markets**: list with filters (Trending, Crypto, Sports, Ending soon), Yes percentage bar and volume on each card.
2. **Market detail**: question, close time, resolution source, price chart, user position, trade panel (Yes/No toggle, amount, expected tokens and payout, Buy button).
3. **Resolution**: proposed answer, lifecycle stepper (Closed, Proposed, Challenge, Final, Redeem), bond amounts, countdown, Dispute and Redeem buttons.
4. **Create market** (later): form for question, outcomes, close time, resolution type, initial liquidity.

### Principles
- Clean and minimal; strong typography; no clutter.
- Optimistic UI updates with clear pending and confirmed states.
- Every transaction shows a readable summary before signing.
- Works on mobile.

## Conventions

- Rust: `cargo fmt` and `cargo clippy -- -D warnings` must pass.
- TypeScript: strict mode, ESLint and Prettier.
- One instruction per file; keep handlers thin and put logic in pure functions that are easy to test.
- Name errors and events clearly; document every instruction's accounts and constraints.
- Commit small and often, with clear messages.

## Milestones

1. Scaffold Anchor workspace and Next.js app; CI running.
2. Config and Market accounts; `create_market`.
3. Fixed-point math and LMSR with property tests.
4. `buy` and `sell` with slippage checks; full tests.
5. Close, propose, dispute, settle, finalize; full lifecycle tests.
6. `redeem` and `cancel_market`.
7. Frontend: markets list and market detail with trading on devnet.
8. Frontend: resolution screen.
9. Pyth-based markets.
10. README, architecture diagram, demo video, devnet deploy.

Rough scope: 4 to 6 weeks.

## Stretch ideas

- Accept tokenized Kalshi positions (SPL) as collateral.
- Builder fees for frontends that route trades.
- An indexer (Rust or Node) for price history and leaderboards.

## Working with Claude

- Ask before adding new dependencies.
- Prefer small, reviewable changes.
- Write or update tests with every program change.
- Explain math and security trade-offs in comments where they are not obvious.
