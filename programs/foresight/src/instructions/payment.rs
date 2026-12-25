//! Collateral transfers shared by the resolution and payout instructions.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::state::Market;

/// Moves the market's bond from `owner`, who must have signed, to the vault.
pub(crate) fn post_bond<'info>(
    market: &Account<'info, Market>,
    owner: &Signer<'info>,
    from: &Account<'info, TokenAccount>,
    bond_vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    token_program: &Program<'info, Token>,
) -> Result<()> {
    token::transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: bond_vault.to_account_info(),
                authority: owner.to_account_info(),
            },
        ),
        market.bond,
        mint.decimals,
    )
}

/// Pays `amount` from one of the market's token accounts, signed by the market.
pub(crate) fn pay_from_market<'info>(
    market: &Account<'info, Market>,
    from: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    market.with_signer(|signer| {
        token::transfer_checked(
            CpiContext::new_with_signer(
                token_program.key(),
                TransferChecked {
                    from: from.to_account_info(),
                    mint: mint.to_account_info(),
                    to: to.to_account_info(),
                    authority: market.to_account_info(),
                },
                signer,
            ),
            amount,
            mint.decimals,
        )
    })
}
