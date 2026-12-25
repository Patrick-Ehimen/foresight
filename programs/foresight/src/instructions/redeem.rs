use anchor_lang::prelude::*;
use anchor_spl::{
    token::{Mint, Token, TokenAccount},
    token_2022::{self, Burn, Token2022},
    token_interface,
};

use super::payment::pay_from_market;
use crate::{
    constants::*,
    error::ForesightError,
    events::Redeemed,
    state::{Config, Market},
};

/// Burns outcome tokens for collateral once the market is resolved or
/// cancelled. Burning is what makes redeeming twice impossible.
#[derive(Accounts)]
#[instruction(outcome: u8)]
pub struct Redeem<'info> {
    /// Owns both holder token accounts.
    pub holder: Signer<'info>,
    /// Source of the collateral mint.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be resolved or cancelled.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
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
    /// The mint of the redeemed outcome.
    #[account(
        mut,
        seeds = [OUTCOME_MINT_SEED, market.key().as_ref(), &[outcome]],
        bump = market.outcome_mint_bump(outcome)?
    )]
    pub outcome_mint: Box<InterfaceAccount<'info, token_interface::Mint>>,
    /// Holds the tokens to burn.
    #[account(
        mut,
        token::mint = outcome_mint,
        token::authority = holder,
        token::token_program = outcome_token_program
    )]
    pub holder_outcome: Box<InterfaceAccount<'info, token_interface::TokenAccount>>,
    /// Receives the payout.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = holder
    )]
    pub holder_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
    /// Token-2022, for outcome tokens.
    pub outcome_token_program: Program<'info, Token2022>,
}

pub fn handle_redeem(ctx: Context<Redeem>, outcome: u8, amount: u64) -> Result<()> {
    let accounts = ctx.accounts;
    let payout = accounts.market.redeem(outcome, amount)?;

    // Burn first: it fails if the holder doesn't have the tokens.
    token_2022::burn(
        CpiContext::new(
            accounts.outcome_token_program.key(),
            Burn {
                mint: accounts.outcome_mint.to_account_info(),
                from: accounts.holder_outcome.to_account_info(),
                authority: accounts.holder.to_account_info(),
            },
        ),
        amount,
    )?;
    pay_from_market(
        &accounts.market,
        &accounts.vault,
        &accounts.holder_collateral,
        &accounts.collateral_mint,
        &accounts.token_program,
        payout,
    )?;

    emit!(Redeemed {
        market: accounts.market.key(),
        holder: accounts.holder.key(),
        outcome,
        amount,
        payout,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
