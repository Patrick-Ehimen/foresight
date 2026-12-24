use anchor_lang::prelude::*;

use crate::{
    constants::CONFIG_SEED,
    error::ForesightError,
    events::ConfigUpdated,
    state::{Config, UpdateConfigParams},
};

/// Changes config values. Only the current admin may call this.
#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    /// Must be the admin stored in `config`.
    pub admin: Signer<'info>,
    /// The config to change.
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ ForesightError::NotAdmin
    )]
    pub config: Account<'info, Config>,
    /// Pass to hand over the admin role. It must sign, so the role can't be
    /// lost to a mistyped address.
    pub new_admin: Option<Signer<'info>>,
}

pub fn handle_update_config(ctx: Context<UpdateConfig>, params: UpdateConfigParams) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.apply(params);
    if let Some(new_admin) = &ctx.accounts.new_admin {
        config.admin = new_admin.key();
    }
    config.validate()?;

    emit!(ConfigUpdated {
        admin: config.admin,
        treasury: config.treasury,
        collateral_mint: config.collateral_mint,
        fee_bps: config.fee_bps,
        default_bond: config.default_bond,
        default_dispute_window: config.default_dispute_window,
    });
    Ok(())
}
