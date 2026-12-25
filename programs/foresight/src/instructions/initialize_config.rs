use anchor_lang::prelude::*;
use anchor_spl::token::Mint;

use crate::{
    constants::{COLLATERAL_DECIMALS, CONFIG_SEED},
    error::ForesightError,
    events::ConfigInitialized,
    program::Foresight,
    state::Config,
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitializeConfigParams {
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub default_bond: u64,
    pub default_dispute_window: i64,
}

/// Creates the global config. Runs once: `init` fails if the PDA exists.
///
/// Only the program's upgrade authority may call this. Otherwise anyone could
/// front-run the deployer and make themselves admin. A program whose upgrade
/// authority was removed can no longer be initialized, so do this first.
#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    /// Upgrade authority; pays the rent.
    #[account(mut)]
    pub authority: Signer<'info>,
    /// The first admin; may be the same key as `authority`. It must sign, so the
    /// config can't be locked for good by a mistyped address.
    pub admin: Signer<'info>,
    /// The config to create.
    #[account(
        init,
        payer = authority,
        space = Config::DISCRIMINATOR.len() + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    /// The token every market will use. `token::Mint` only accepts the classic SPL Token program. Token-2022
    /// extensions such as transfer fees or a permanent delegate could leave a
    /// vault holding less than the program expects.
    #[account(
        constraint = collateral_mint.decimals == COLLATERAL_DECIMALS
            @ ForesightError::InvalidCollateralMint
    )]
    pub collateral_mint: Account<'info, Mint>,
    /// This program; proves that `program_data` belongs to it.
    #[account(
        constraint = program.programdata_address()? == Some(program_data.key())
            @ ForesightError::NotUpgradeAuthority
    )]
    pub program: Program<'info, Foresight>,
    #[account(
        constraint = program_data.upgrade_authority_address == Some(authority.key())
            @ ForesightError::NotUpgradeAuthority
    )]
    pub program_data: Account<'info, ProgramData>,
    /// Creates the config account.
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize_config(
    ctx: Context<InitializeConfig>,
    params: InitializeConfigParams,
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.set_inner(Config {
        admin: ctx.accounts.admin.key(),
        treasury: params.treasury,
        collateral_mint: ctx.accounts.collateral_mint.key(),
        fee_bps: params.fee_bps,
        default_bond: params.default_bond,
        default_dispute_window: params.default_dispute_window,
        bump: ctx.bumps.config,
    });
    config.validate()?;

    emit!(ConfigInitialized {
        admin: config.admin,
        treasury: config.treasury,
        collateral_mint: config.collateral_mint,
        fee_bps: config.fee_bps,
        default_bond: config.default_bond,
        default_dispute_window: config.default_dispute_window,
    });
    Ok(())
}
