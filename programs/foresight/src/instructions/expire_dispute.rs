use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::payment::pay_from_market;
use crate::{
    constants::*,
    error::ForesightError,
    events::DisputeExpired,
    state::{Config, Dispute, Market, Proposal},
};

/// Settles a dispute as invalid once the arbiter has missed the deadline, and
/// refunds both bonds. Anyone may call this.
///
/// Proposer and disputer can be the same wallet, so their token accounts are
/// marked `dup`. Without it Anchor rejects the repeated account, and one wallet
/// on two sides could leave the market stuck. Repeats are safe here: the token
/// program does every write, and the balances loaded are never used.
#[derive(Accounts)]
pub struct ExpireDispute<'info> {
    /// Source of the collateral mint.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be disputed, with the ruling deadline passed.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    /// The disputed proposal.
    #[account(
        seeds = [PROPOSAL_SEED, market.key().as_ref()],
        bump = proposal.bump
    )]
    pub proposal: Box<Account<'info, Proposal>>,
    /// The dispute to expire. Sets the deadline.
    #[account(
        seeds = [DISPUTE_SEED, market.key().as_ref()],
        bump = dispute.bump
    )]
    pub dispute: Box<Account<'info, Dispute>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, Mint>>,
    /// Holds both bonds.
    #[account(
        mut,
        seeds = [BOND_VAULT_SEED, market.key().as_ref()],
        bump = proposal.bond_vault_bump
    )]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    /// Any collateral account the proposer owns.
    #[account(
        mut,
        dup,
        token::mint = collateral_mint,
        token::authority = proposal.proposer
    )]
    pub proposer_collateral: Box<Account<'info, TokenAccount>>,
    /// Any collateral account the disputer owns.
    #[account(
        mut,
        dup,
        token::mint = collateral_mint,
        token::authority = dispute.disputer
    )]
    pub disputer_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
}

pub fn handle_expire_dispute(ctx: Context<ExpireDispute>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let accounts = ctx.accounts;
    accounts
        .market
        .expire(accounts.dispute.ruling_deadline, now)?;

    for to in [&accounts.proposer_collateral, &accounts.disputer_collateral] {
        pay_from_market(
            &accounts.market,
            &accounts.bond_vault,
            to,
            &accounts.collateral_mint,
            &accounts.token_program,
            accounts.market.bond,
        )?;
    }

    emit!(DisputeExpired {
        market: accounts.market.key(),
        timestamp: now,
    });
    Ok(())
}
