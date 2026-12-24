use anchor_lang::prelude::*;

#[event]
pub struct ConfigInitialized {
    pub admin: Pubkey,
    pub treasury: Pubkey,
    pub collateral_mint: Pubkey,
    pub fee_bps: u16,
    pub default_bond: u64,
    pub default_dispute_window: i64,
}

/// Carries the full config after the update, so indexers need no prior state.
#[event]
pub struct ConfigUpdated {
    pub admin: Pubkey,
    pub treasury: Pubkey,
    pub collateral_mint: Pubkey,
    pub fee_bps: u16,
    pub default_bond: u64,
    pub default_dispute_window: i64,
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub market_id: u64,
    pub question_hash: [u8; 32],
    pub outcome_count: u8,
    pub liquidity: u64,
    /// Collateral the creator put in the vault.
    pub deposit: u64,
    pub close_time: i64,
}
