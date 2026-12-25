use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

/// Required of the collateral mint, and used for outcome tokens too, so one
/// winning token redeems for exactly one collateral token. The limits below are
/// only meaningful at this precision.
#[constant]
pub const COLLATERAL_DECIMALS: u8 = 6;

/// Hard limits on what the admin can configure. They live in code, not in
/// `Config`, so a compromised admin key can't set a confiscatory fee or a
/// dispute window too short to use.
///
/// 5%.
#[constant]
pub const MAX_FEE_BPS: u16 = 500;

/// Bonds are in collateral base units. At `COLLATERAL_DECIMALS` the
/// limits are 1 to 100,000 tokens. A zero bond would make spam proposals free.
#[constant]
pub const MIN_BOND: u64 = 1_000_000;
#[constant]
pub const MAX_BOND: u64 = 100_000_000_000u64;

/// Dispute window limits, in seconds: 1 minute to 14 days. The floor is this
/// low so the whole lifecycle can be demoed on devnet in a few minutes; raise
/// it before any deployment that holds real funds.
#[constant]
pub const MIN_DISPUTE_WINDOW: i64 = 60;
#[constant]
pub const MAX_DISPUTE_WINDOW: i64 = 14 * 24 * 60 * 60;

/// How long the arbiter has to rule on a dispute: 7 days. After that anyone can
/// expire the dispute, so an absent arbiter can't lock funds forever.
#[constant]
pub const RULING_WINDOW: i64 = 7 * 24 * 60 * 60;

#[constant]
pub const MARKET_SEED: &[u8] = b"market";
#[constant]
pub const VAULT_SEED: &[u8] = b"vault";
#[constant]
pub const OUTCOME_MINT_SEED: &[u8] = b"outcome";
#[constant]
pub const PROPOSAL_SEED: &[u8] = b"proposal";
#[constant]
pub const DISPUTE_SEED: &[u8] = b"dispute";
#[constant]
pub const BOND_VAULT_SEED: &[u8] = b"bond_vault";

/// Creating a market makes one mint per outcome in a single transaction, and
/// `Market` stores a quantity for each, so the maximum bounds both.
#[constant]
pub const MIN_OUTCOMES: u8 = 2;
#[constant]
pub const MAX_OUTCOMES: u8 = 8;

/// Limits on the LMSR liquidity parameter `b`: 10 to 1,000,000 tokens.
/// Very small values make every trade swing the price; the maximum keeps the
/// fixed-point math far from overflow.
#[constant]
pub const MIN_LIQUIDITY: u64 = 10_000_000;
#[constant]
pub const MAX_LIQUIDITY: u64 = 1_000_000_000_000u64;

/// How far ahead a market may close, in seconds: 1 minute to 1 year.
#[constant]
pub const MIN_MARKET_DURATION: i64 = 60;
#[constant]
pub const MAX_MARKET_DURATION: i64 = 365 * 24 * 60 * 60;
