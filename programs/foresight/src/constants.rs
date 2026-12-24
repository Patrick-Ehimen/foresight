use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

/// The classic SPL Token program. Collateral must be one of its mints: Token-2022
/// extensions such as transfer fees or a permanent delegate could leave a vault
/// holding less than the program expects.
pub const COLLATERAL_TOKEN_PROGRAM: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

/// The bond limits below are only meaningful at this precision.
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
