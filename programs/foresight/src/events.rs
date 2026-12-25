use anchor_lang::prelude::*;

use crate::{constants::MAX_OUTCOMES, state::Answer};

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

/// A buy or a sell. Holds enough to build price history without other reads.
#[event]
pub struct Traded {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub outcome: u8,
    pub is_buy: bool,
    /// Outcome tokens bought or sold.
    pub amount: u64,
    /// Collateral into (buy) or out of (sell) the vault. A buyer pays the fee
    /// on top; a seller receives this minus the fee.
    pub collateral: u64,
    pub fee: u64,
    /// Prices after the trade, scaled by `PRICE_SCALE`; unused entries are 0.
    pub prices: [u64; MAX_OUTCOMES as usize],
    pub timestamp: i64,
}

#[event]
pub struct MarketClosed {
    pub market: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct OutcomeProposed {
    pub market: Pubkey,
    pub proposer: Pubkey,
    pub outcome: u8,
    pub bond: u64,
    pub proposed_at: i64,
    pub dispute_deadline: i64,
}

#[event]
pub struct OutcomeDisputed {
    pub market: Pubkey,
    pub disputer: Pubkey,
    pub bond: u64,
    pub ruling_deadline: i64,
    pub timestamp: i64,
}

#[event]
pub struct DisputeSettled {
    pub market: Pubkey,
    pub arbiter: Pubkey,
    pub ruling: Answer,
    pub proposer_payout: u64,
    pub disputer_payout: u64,
    pub fee: u64,
    pub timestamp: i64,
}

#[event]
pub struct MarketFinalized {
    pub market: Pubkey,
    /// The winning outcome.
    pub outcome: u8,
    pub timestamp: i64,
}

/// The arbiter missed the ruling deadline. Both bonds were refunded.
#[event]
pub struct DisputeExpired {
    pub market: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct MarketCancelled {
    pub market: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct Redeemed {
    pub market: Pubkey,
    pub holder: Pubkey,
    pub outcome: u8,
    /// Outcome tokens burned.
    pub amount: u64,
    /// Collateral paid.
    pub payout: u64,
    pub timestamp: i64,
}

#[event]
pub struct LiquidityWithdrawn {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}
