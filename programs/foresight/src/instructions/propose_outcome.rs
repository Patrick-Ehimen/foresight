use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::ForesightError,
    events::OutcomeProposed,
    state::{Config, Market, Proposal},
};

/// Posts an answer for a closed market with a bond, which starts the dispute
/// window. Anyone may propose, but a market gets only one proposal.
#[derive(Accounts)]
pub struct ProposeOutcome<'info> {
    /// Pays the rent and the bond.
    #[account(mut)]
    pub proposer: Signer<'info>,
    /// Source of the collateral mint.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be closed. Sets the bond and the dispute window.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    /// The proposal to create.
    #[account(
        init,
        payer = proposer,
        space = Proposal::DISCRIMINATOR.len() + Proposal::INIT_SPACE,
        seeds = [PROPOSAL_SEED, market.key().as_ref()],
        bump
    )]
    pub proposal: Box<Account<'info, Proposal>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, Mint>>,
    /// Holds this market's bonds, controlled by the market. It is separate from
    /// the collateral vault so bonds and payouts can never draw on each other.
    #[account(
        init,
        payer = proposer,
        seeds = [BOND_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = collateral_mint,
        token::authority = market,
        token::token_program = token_program
    )]
    pub bond_vault: Box<Account<'info, TokenAccount>>,
    /// Pays the bond. Must belong to the proposer.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = proposer
    )]
    pub proposer_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
    /// Creates the proposal and the bond vault.
    pub system_program: Program<'info, System>,
}

pub fn handle_propose_outcome(ctx: Context<ProposeOutcome>, outcome: u8) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let accounts = ctx.accounts;
    let dispute_deadline = accounts.market.propose(outcome, now)?;
    let bond = accounts.market.bond;

    token::transfer_checked(
        CpiContext::new(
            accounts.token_program.key(),
            TransferChecked {
                from: accounts.proposer_collateral.to_account_info(),
                mint: accounts.collateral_mint.to_account_info(),
                to: accounts.bond_vault.to_account_info(),
                authority: accounts.proposer.to_account_info(),
            },
        ),
        bond,
        accounts.collateral_mint.decimals,
    )?;

    accounts.proposal.set_inner(Proposal {
        market: accounts.market.key(),
        proposer: accounts.proposer.key(),
        outcome,
        bond,
        proposed_at: now,
        dispute_deadline,
        bump: ctx.bumps.proposal,
        bond_vault_bump: ctx.bumps.bond_vault,
    });

    emit!(OutcomeProposed {
        market: accounts.market.key(),
        proposer: accounts.proposer.key(),
        outcome,
        bond,
        proposed_at: now,
        dispute_deadline,
    });
    Ok(())
}
