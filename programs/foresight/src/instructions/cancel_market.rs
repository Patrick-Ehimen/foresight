use anchor_lang::prelude::*;

use crate::{constants::MARKET_SEED, events::MarketCancelled, state::Market};

/// Cancels a market that was ruled invalid or whose dispute expired. Holders
/// can then redeem every outcome for an equal share. Anyone may call this.
#[derive(Accounts)]
pub struct CancelMarket<'info> {
    /// Must be settled as invalid.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
}

pub fn handle_cancel_market(ctx: Context<CancelMarket>) -> Result<()> {
    ctx.accounts.market.cancel()?;

    emit!(MarketCancelled {
        market: ctx.accounts.market.key(),
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
