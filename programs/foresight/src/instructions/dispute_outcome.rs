use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::payment::post_bond;
use crate::{
    constants::*,
    error::ForesightError,
    events::OutcomeDisputed,
    state::{Config, Dispute, Market, Proposal},
};

/// Challenges the proposed outcome with a matching bond, which sends the
/// question to the arbiter. Anyone may dispute, once per market.
#[derive(Accounts)]
pub struct DisputeOutcome<'info> {
    /// Pays the rent and the bond.
    #[account(mut)]
    pub disputer: Signer<'info>,
    /// Source of the collateral mint.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must have a proposal that is still in its dispute window.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    /// The disputed proposal. Sets the deadline.
    #[account(
        seeds = [PROPOSAL_SEED, market.key().as_ref()],
        bump = proposal.bump
    )]
    pub proposal: Box<Account<'info, Proposal>>,
    /// The dispute to create.
    #[account(
        init,
        payer = disputer,
        space = Dispute::DISCRIMINATOR.len() + Dispute::INIT_SPACE,
        seeds = [DISPUTE_SEED, market.key().as_ref()],
        bump
    )]
    pub dispute: Box<Account<'info, Dispute>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, Mint>>,
    /// Holds this market's bonds.
    #[account(
        mut,
        seeds = [BOND_VAULT_SEED, market.key().as_ref()],
        bump = proposal.bond_vault_bump
    )]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    /// Pays the bond. Must belong to the disputer.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = disputer
    )]
    pub disputer_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
    /// Creates the dispute.
    pub system_program: Program<'info, System>,
}

pub fn handle_dispute(ctx: Context<DisputeOutcome>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let accounts = ctx.accounts;
    let ruling_deadline = accounts
        .market
        .dispute(accounts.proposal.dispute_deadline, now)?;

    post_bond(
        &accounts.market,
        &accounts.disputer,
        &accounts.disputer_collateral,
        &accounts.bond_vault,
        &accounts.collateral_mint,
        &accounts.token_program,
    )?;

    let bond = accounts.market.bond;
    accounts.dispute.set_inner(Dispute {
        market: accounts.market.key(),
        disputer: accounts.disputer.key(),
        bond,
        created_at: now,
        ruling_deadline,
        bump: ctx.bumps.dispute,
    });

    emit!(OutcomeDisputed {
        market: accounts.market.key(),
        disputer: accounts.disputer.key(),
        bond,
        ruling_deadline,
        timestamp: now,
    });
    Ok(())
}
