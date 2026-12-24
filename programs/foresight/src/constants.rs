use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

/// Hard limits on what the admin can configure. They live in code, not in
/// `Config`, so a compromised admin key can't set a confiscatory fee or a
/// dispute window too short to use.
///
/// 5%.
#[constant]
pub const MAX_FEE_BPS: u16 = 500;

/// Bonds are in collateral base units. The limits assume 6 decimals (USDC):
/// 1 to 100,000 tokens. A zero bond would make spam proposals free.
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
