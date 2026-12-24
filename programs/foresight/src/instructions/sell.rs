use anchor_lang::prelude::*;
use anchor_spl::token_2022::{self, Burn};

use super::Trade;
use crate::{
    error::ForesightError,
    math::{fee::fee, lmsr::sell_proceeds},
};

/// Burns exactly `amount` of the trader's `outcome` tokens. The vault pays the
/// LMSR proceeds: the fee to the treasury and the rest to the trader. Fails if
/// the trader would receive less than `min_proceeds`.
pub fn handle_sell(
    ctx: Context<Trade>,
    outcome: u8,
    amount: u64,
    min_proceeds: u64,
    deadline: i64,
) -> Result<()> {
    let now = ctx.accounts.check(amount, deadline)?;

    let market = &mut ctx.accounts.market;
    let index = usize::from(outcome);
    let proceeds = sell_proceeds(market.active_quantities(), market.liquidity, index, amount)?;
    let fee = fee(proceeds, market.fee_bps)?;
    let net = proceeds
        .checked_sub(fee)
        .ok_or(ForesightError::MathOverflow)?;
    require!(net >= min_proceeds, ForesightError::SlippageExceeded);

    market.quantities[index] = market.quantities[index]
        .checked_sub(amount)
        .ok_or(ForesightError::InsufficientQuantity)?;

    let accounts = &*ctx.accounts;
    // Burn first: it fails if the trader doesn't hold the tokens.
    token_2022::burn(
        CpiContext::new(
            accounts.outcome_token_program.key(),
            Burn {
                mint: accounts.outcome_mint.to_account_info(),
                from: accounts.trader_outcome.to_account_info(),
                authority: accounts.trader.to_account_info(),
            },
        ),
        amount,
    )?;
    for (to, amount) in [
        (&accounts.trader_collateral, net),
        (&accounts.treasury_collateral, fee),
    ] {
        accounts.transfer_collateral(
            &accounts.vault,
            to,
            accounts.market.to_account_info(),
            amount,
        )?;
    }

    accounts.emit_traded(outcome, false, amount, proceeds, fee, now)
}
