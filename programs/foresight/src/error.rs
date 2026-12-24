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
    #[msg("Collateral must be an initialized SPL Token mint with 6 decimals")]
    InvalidCollateralMint,
}
