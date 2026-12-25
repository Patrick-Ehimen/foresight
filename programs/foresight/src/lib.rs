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

    /// Buys exactly `amount` outcome tokens for at most `max_cost`, fee included.
    pub fn buy(
        ctx: Context<Trade>,
        outcome: u8,
        amount: u64,
        max_cost: u64,
        deadline: i64,
    ) -> Result<()> {
        crate::instructions::buy::handle_buy(ctx, outcome, amount, max_cost, deadline)
    }

    /// Sells exactly `amount` outcome tokens for at least `min_proceeds`, after
    /// the fee.
    pub fn sell(
        ctx: Context<Trade>,
        outcome: u8,
        amount: u64,
        min_proceeds: u64,
        deadline: i64,
    ) -> Result<()> {
        crate::instructions::sell::handle_sell(ctx, outcome, amount, min_proceeds, deadline)
    }

    /// Closes a market whose close time has passed. Anyone may call it.
    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        crate::instructions::close_market::handle_close_market(ctx)
    }

    /// Proposes the winning outcome of a closed market, posting the bond.
    pub fn propose_outcome(ctx: Context<ProposeOutcome>, outcome: u8) -> Result<()> {
        crate::instructions::propose_outcome::handle_propose_outcome(ctx, outcome)
    }

    /// Disputes the proposed outcome within its window, matching the bond.
    pub fn dispute(ctx: Context<DisputeOutcome>) -> Result<()> {
        crate::instructions::dispute_outcome::handle_dispute(ctx)
    }

    /// Rules on a dispute and pays out the bonds. Admin only.
    pub fn settle_dispute(ctx: Context<SettleDispute>, ruling: Answer) -> Result<()> {
        crate::instructions::settle_dispute::handle_settle_dispute(ctx, ruling)
    }

    /// Resolves a market whose answer can no longer change. Anyone may call it.
    pub fn finalize(ctx: Context<Finalize>) -> Result<()> {
        crate::instructions::finalize::handle_finalize(ctx)
    }

    /// Voids a market whose dispute got no ruling in time, refunding both
    /// bonds. Anyone may call it.
    pub fn expire_dispute(ctx: Context<ExpireDispute>) -> Result<()> {
        crate::instructions::expire_dispute::handle_expire_dispute(ctx)
    }

    /// Cancels an invalid market, which opens refunds. Anyone may call it.
    pub fn cancel_market(ctx: Context<CancelMarket>) -> Result<()> {
        crate::instructions::cancel_market::handle_cancel_market(ctx)
    }

    /// Burns `amount` outcome tokens for their payout: 1:1 for the winner of a
    /// resolved market, or an equal share for any outcome of a cancelled one.
    pub fn redeem(ctx: Context<Redeem>, outcome: u8, amount: u64) -> Result<()> {
        crate::instructions::redeem::handle_redeem(ctx, outcome, amount)
    }

    /// Pays the creator everything in the vault that holders aren't owed.
    pub fn withdraw_liquidity(ctx: Context<WithdrawLiquidity>) -> Result<()> {
        crate::instructions::withdraw_liquidity::handle_withdraw_liquidity(ctx)
    }
}
