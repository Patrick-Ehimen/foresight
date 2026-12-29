use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::payment::pay_from_market;
use crate::{
    constants::*,
    error::ForesightError,
    events::DisputeSettled,
    state::{Answer, BondPayouts, Config, Dispute, Market, Proposal},
};

/// Records the arbiter's ruling and pays out both bonds. The arbiter is the
/// config admin in v1.
///
/// Proposer, disputer and treasury can be the same wallet, so their token
/// accounts are marked `dup`. Without it Anchor rejects the repeated account,
/// and one wallet on two sides could leave the market stuck. Repeats are safe
/// here: the token program does every write, and the balances loaded are never
/// used.
#[derive(Accounts)]
pub struct SettleDispute<'info> {
    /// The arbiter. Must be the admin stored in `config`.
    pub admin: Signer<'info>,
    /// Source of the arbiter, the collateral mint and the treasury.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ ForesightError::NotAdmin,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be disputed, with time left to rule.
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
    /// The dispute to settle.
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
    /// Any collateral account the proposer owns, so neither side can block the
    /// ruling by closing one.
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
    /// Receives the fee. Any collateral account the treasury wallet owns.
    #[account(
        mut,
        dup,
        token::mint = collateral_mint,
        token::authority = config.treasury
    )]
    pub treasury_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
}

pub fn handle_settle_dispute(ctx: Context<SettleDispute>, ruling: Answer) -> Result<()> {
    let accounts = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    accounts
        .market
        .settle(ruling, accounts.dispute.ruling_deadline, now)?;
    let payouts = BondPayouts::new(
        accounts.market.bond,
        accounts.market.fee_bps,
        accounts.proposal.outcome,
        ruling,
    )?;

    for (to, amount) in [
        (&accounts.proposer_collateral, payouts.proposer),
        (&accounts.disputer_collateral, payouts.disputer),
        (&accounts.treasury_collateral, payouts.fee),
    ] {
        pay_from_market(
            &accounts.market,
            &accounts.bond_vault,
            to,
            &accounts.collateral_mint,
            &accounts.token_program,
            amount,
        )?;
    }

    emit!(DisputeSettled {
        market: accounts.market.key(),
        arbiter: accounts.admin.key(),
        ruling,
        proposer_payout: payouts.proposer,
        disputer_payout: payouts.disputer,
        fee: payouts.fee,
        timestamp: now,
    });
    Ok(())
}
