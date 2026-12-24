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
