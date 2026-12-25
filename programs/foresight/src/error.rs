use anchor_lang::prelude::*;

#[error_code]
pub enum ForesightError {
    #[msg("Only the program's upgrade authority can initialize the config")]
    NotUpgradeAuthority,
    #[msg("Only the config admin can do this")]
    NotAdmin,
    #[msg("Fee is above the maximum")]
    FeeTooHigh,
    #[msg("Bond is outside the allowed range")]
    BondOutOfRange,
    #[msg("Dispute window is outside the allowed range")]
    DisputeWindowOutOfRange,
    #[msg("Admin and treasury can't be the default public key")]
    InvalidAddress,
    #[msg("The collateral mint must have 6 decimals")]
    InvalidCollateralMint,
    #[msg("Outcome count is outside the allowed range")]
    OutcomeCountOutOfRange,
    #[msg("Liquidity is outside the allowed range")]
    LiquidityOutOfRange,
    #[msg("Close time is too soon or too far away")]
    CloseTimeOutOfRange,
    #[msg("Pass one outcome mint PDA per outcome, in order")]
    InvalidOutcomeMints,
    #[msg("The market has no such outcome")]
    InvalidOutcome,
    #[msg("The market is not open for trading")]
    MarketNotOpen,
    #[msg("The trade's deadline has passed")]
    DeadlinePassed,
    #[msg("The price moved past the trade's limit")]
    SlippageExceeded,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Can't sell more tokens than the market has sold")]
    InsufficientQuantity,
    // Add new errors at the end: codes are numbered by position.
    #[msg("The market's close time has not passed yet")]
    CloseTimeNotReached,
    #[msg("The market is not closed and awaiting a proposal")]
    MarketNotClosed,
    #[msg("The market has no proposal open to dispute")]
    MarketNotProposed,
    #[msg("The dispute window has ended")]
    DisputeWindowEnded,
    #[msg("The dispute window has not ended yet")]
    DisputeWindowNotEnded,
    #[msg("The market has no dispute to settle")]
    MarketNotDisputed,
    #[msg("The market is not ready to finalize")]
    MarketNotFinalizable,
    #[msg("The market was ruled invalid, so it must be cancelled instead")]
    MarketInvalid,
    #[msg("The arbiter's time to rule has ended")]
    RulingWindowEnded,
    #[msg("The arbiter still has time to rule")]
    RulingWindowNotEnded,
    #[msg("Only a market ruled invalid can be cancelled")]
    MarketNotCancellable,
    #[msg("The market is not resolved or cancelled yet")]
    MarketNotPayable,
    #[msg("This outcome did not win")]
    LosingOutcome,
    #[msg("The amount is too small to pay out anything")]
    PayoutTooSmall,
    #[msg("Only the market's creator can do this")]
    NotCreator,
    #[msg("Everything left in the vault is owed to token holders")]
    NothingToWithdraw,
}
