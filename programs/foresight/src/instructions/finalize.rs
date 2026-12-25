use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::payment::pay_from_market;
use crate::{
    constants::*,
    error::ForesightError,
    events::MarketFinalized,
    state::{Config, Market, Proposal},
};

/// Resolves a market, making its answer final. Works after a dispute window
/// with no dispute, returning the proposer's bond, or after a settled dispute,
/// whose bonds are already paid. Anyone may call this.
#[derive(Accounts)]
pub struct Finalize<'info> {
    /// Source of the collateral mint.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be proposed with its window over, or settled with a valid outcome.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    /// The market's proposal.
    #[account(
        seeds = [PROPOSAL_SEED, market.key().as_ref()],
        bump = proposal.bump
    )]
    pub proposal: Box<Account<'info, Proposal>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, Mint>>,
    /// Holds the proposer's bond, unless a dispute was settled.
    #[account(
        mut,
        seeds = [BOND_VAULT_SEED, market.key().as_ref()],
        bump = proposal.bond_vault_bump
    )]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    /// Any collateral account the proposer owns. Anyone can create one, so the
    /// proposer can't block this by closing theirs.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = proposal.proposer
    )]
    pub proposer_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
}

pub fn handle_finalize(ctx: Context<Finalize>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let accounts = ctx.accounts;
    let proposal = &accounts.proposal;
    let finalized = accounts
        .market
        .finalize(proposal.outcome, proposal.dispute_deadline, now)?;

    pay_from_market(
        &accounts.market,
        &accounts.bond_vault,
        &accounts.proposer_collateral,
        &accounts.collateral_mint,
        &accounts.token_program,
        finalized.bond_refund,
    )?;

    emit!(MarketFinalized {
        market: accounts.market.key(),
        outcome: finalized.outcome,
        timestamp: now,
    });
    Ok(())
}
