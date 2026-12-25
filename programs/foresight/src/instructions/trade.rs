//! What `buy` and `sell` share: their accounts and the checks before a trade.

use anchor_lang::prelude::*;
use anchor_spl::{
    token::{self, Token, TransferChecked},
    token_2022::Token2022,
    token_interface,
};

use crate::{
    constants::*,
    error::ForesightError,
    events::Traded,
    math::lmsr::prices,
    state::{Config, Market},
};

#[derive(Accounts)]
#[instruction(outcome: u8)]
pub struct Trade<'info> {
    /// Owns both trader token accounts.
    pub trader: Signer<'info>,
    /// Source of the collateral mint and the treasury.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// Must be open. Its quantities set the price and change with the trade.
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump
    )]
    pub market: Box<Account<'info, Market>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, token::Mint>>,
    /// This market's collateral.
    #[account(
        mut,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump = market.vault_bump
    )]
    pub vault: Box<Account<'info, token::TokenAccount>>,
    /// The mint of the traded outcome.
    #[account(
        mut,
        seeds = [OUTCOME_MINT_SEED, market.key().as_ref(), &[outcome]],
        bump = market.outcome_mint_bump(outcome)?
    )]
    pub outcome_mint: Box<InterfaceAccount<'info, token_interface::Mint>>,
    /// Pays for a buy or receives the proceeds of a sale.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = trader
    )]
    pub trader_collateral: Box<Account<'info, token::TokenAccount>>,
    /// Receives bought tokens or holds the ones to sell. Must exist already; clients create it in the same transaction.
    #[account(
        mut,
        token::mint = outcome_mint,
        token::authority = trader,
        token::token_program = outcome_token_program
    )]
    pub trader_outcome: Box<InterfaceAccount<'info, token_interface::TokenAccount>>,
    /// Receives the fee. Any collateral account the treasury wallet owns.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = config.treasury
    )]
    pub treasury_collateral: Box<Account<'info, token::TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
    /// Token-2022, for outcome tokens.
    pub outcome_token_program: Program<'info, Token2022>,
}

impl<'info> Trade<'info> {
    /// Checks everything about a trade except its price. Returns the time.
    pub(crate) fn check(&self, amount: u64, deadline: i64) -> Result<i64> {
        let now = Clock::get()?.unix_timestamp;
        require!(now <= deadline, ForesightError::DeadlinePassed);
        self.market.require_open(now)?;
        require!(amount > 0, ForesightError::ZeroAmount);
        Ok(now)
    }

    /// Moves collateral. The market signs for the vault; a trader's signature
    /// carries over from the transaction, so the extra seeds are harmless.
    pub(crate) fn transfer_collateral(
        &self,
        from: &Account<'info, token::TokenAccount>,
        to: &Account<'info, token::TokenAccount>,
        authority: AccountInfo<'info>,
        amount: u64,
    ) -> Result<()> {
        if amount == 0 {
            return Ok(());
        }
        self.with_market_signer(|signer| {
            token::transfer_checked(
                CpiContext::new_with_signer(
                    self.token_program.key(),
                    TransferChecked {
                        from: from.to_account_info(),
                        mint: self.collateral_mint.to_account_info(),
                        to: to.to_account_info(),
                        authority,
                    },
                    signer,
                ),
                amount,
                self.collateral_mint.decimals,
            )
        })
    }

    /// Runs a CPI with the market PDA's signer seeds.
    pub(crate) fn with_market_signer<T>(&self, cpi: impl FnOnce(&[&[&[u8]]]) -> T) -> T {
        cpi(&[&[
            MARKET_SEED,
            self.market.creator.as_ref(),
            &self.market.market_id.to_le_bytes(),
            &[self.market.bump],
        ]])
    }

    /// Emits `Traded`. Call after updating the market's quantities.
    pub(crate) fn emit_traded(
        &self,
        outcome: u8,
        is_buy: bool,
        amount: u64,
        collateral: u64,
        fee: u64,
        timestamp: i64,
    ) -> Result<()> {
        emit!(Traded {
            market: self.market.key(),
            trader: self.trader.key(),
            outcome,
            is_buy,
            amount,
            collateral,
            fee,
            prices: prices(self.market.active_quantities(), self.market.liquidity)?,
            timestamp,
        });
        Ok(())
    }
}
