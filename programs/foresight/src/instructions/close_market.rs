use anchor_lang::prelude::*;

use crate::{constants::MARKET_SEED, events::MarketClosed, state::Market};

/// Marks a market closed once its close time has passed. Anyone may call this,
/// so resolution never waits on the creator.
#[derive(Accounts)]
pub struct CloseMarket<'info> {
    /// Must be open and past its close time.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
}

pub fn handle_close_market(ctx: Context<CloseMarket>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    ctx.accounts.market.close_trading(now)?;

    emit!(MarketClosed {
        market: ctx.accounts.market.key(),
        timestamp: now,
    });
    Ok(())
}
