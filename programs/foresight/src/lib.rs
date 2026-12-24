pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod math;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("FttemToEFab8UokB75Hi3LXSfMTRArpRJT9HTFBzWAEj");

#[program]
pub mod foresight {
    use super::*;

    /// Creates the global config. Upgrade authority only.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        params: InitializeConfigParams,
    ) -> Result<()> {
        crate::instructions::initialize_config::handle_initialize_config(ctx, params)
    }

    /// Changes config values, and optionally the admin. Admin only.
    pub fn update_config(ctx: Context<UpdateConfig>, params: UpdateConfigParams) -> Result<()> {
        crate::instructions::update_config::handle_update_config(ctx, params)
    }

    /// Creates a market with its vault and outcome mints, funded by the caller.
    pub fn create_market<'info>(
        ctx: Context<'info, CreateMarket<'info>>,
        params: CreateMarketParams,
    ) -> Result<()> {
        crate::instructions::create_market::handle_create_market(ctx, params)
    }
}
