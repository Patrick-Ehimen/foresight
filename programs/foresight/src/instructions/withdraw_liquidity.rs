use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::payment::pay_from_market;
use crate::{
    constants::*,
    error::ForesightError,
    events::LiquidityWithdrawn,
    state::{Config, Market},
};

/// Returns what is left of the creator's liquidity once the market is resolved
/// or cancelled. What holders are owed stays in the vault, however late they
/// redeem.
#[derive(Accounts)]
pub struct WithdrawLiquidity<'info> {
    /// Must be the market's creator.
    pub creator: Signer<'info>,
    /// Source of the collateral mint.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be resolved or cancelled.
    #[account(
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
        has_one = creator @ ForesightError::NotCreator
    )]
    pub market: Box<Account<'info, Market>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, Mint>>,
    /// This market's collateral.
    #[account(
        mut,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump = market.vault_bump
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// Receives the withdrawal.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = creator
    )]
    pub creator_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw_liquidity(ctx: Context<WithdrawLiquidity>) -> Result<()> {
    let accounts = ctx.accounts;
    let amount = accounts
        .vault
        .amount
        .checked_sub(accounts.market.owed()?)
        .ok_or(ForesightError::MathOverflow)?;
    require!(amount > 0, ForesightError::NothingToWithdraw);

    pay_from_market(
        &accounts.market,
        &accounts.vault,
        &accounts.creator_collateral,
        &accounts.collateral_mint,
        &accounts.token_program,
        amount,
    )?;

    emit!(LiquidityWithdrawn {
        market: accounts.market.key(),
        creator: accounts.creator.key(),
        amount,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
