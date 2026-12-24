use anchor_lang::prelude::*;
use anchor_spl::token_2022::{self, MintTo};

use super::Trade;
use crate::{
    error::ForesightError,
    math::{fee::fee, lmsr::buy_cost},
};

/// Mints exactly `amount` tokens of `outcome` to the trader. The LMSR cost goes
/// to the vault and the fee, charged on top, to the treasury. Fails if the two
/// together exceed `max_cost`.
pub fn handle_buy(
    ctx: Context<Trade>,
    outcome: u8,
    amount: u64,
    max_cost: u64,
    deadline: i64,
) -> Result<()> {
    let now = ctx.accounts.check(amount, deadline)?;

    let market = &mut ctx.accounts.market;
    let index = usize::from(outcome);
    let cost = buy_cost(market.active_quantities(), market.liquidity, index, amount)?;
    let fee = fee(cost, market.fee_bps)?;
    let total = cost.checked_add(fee).ok_or(ForesightError::MathOverflow)?;
    require!(total <= max_cost, ForesightError::SlippageExceeded);

    market.quantities[index] = market.quantities[index]
        .checked_add(amount)
        .ok_or(ForesightError::MathOverflow)?;

    let accounts = &*ctx.accounts;
    for (to, amount) in [
        (&accounts.vault, cost),
        (&accounts.treasury_collateral, fee),
    ] {
        accounts.transfer_collateral(
            &accounts.trader_collateral,
            to,
            accounts.trader.to_account_info(),
            amount,
        )?;
    }
    accounts.with_market_signer(|signer| {
        token_2022::mint_to(
            CpiContext::new_with_signer(
                accounts.outcome_token_program.key(),
                MintTo {
                    mint: accounts.outcome_mint.to_account_info(),
                    to: accounts.trader_outcome.to_account_info(),
                    authority: accounts.market.to_account_info(),
                },
                signer,
            ),
            amount,
        )
    })?;

    accounts.emit_traded(outcome, true, amount, cost, fee, now)
}
