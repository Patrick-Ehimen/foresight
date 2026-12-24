use anchor_lang::prelude::*;

use crate::{constants::*, error::ForesightError};

/// Checks that an account is a usable collateral mint.
///
/// Reads the fixed 82-byte SPL Token mint layout directly: decimals at byte 44,
/// is_initialized at byte 45. The length check rules out token accounts (165
/// bytes), which have the same owner.
pub fn is_valid_collateral_mint(owner: &Pubkey, data: &[u8]) -> bool {
    const MINT_LEN: usize = 82;
    *owner == COLLATERAL_TOKEN_PROGRAM
        && data.len() == MINT_LEN
        && data[44] == COLLATERAL_DECIMALS
        && data[45] == 1
}

/// Global protocol settings. One per program, at `["config"]`.
#[account]
#[derive(InitSpace, Debug, PartialEq, Eq)]
pub struct Config {
    /// Can update this config; also the dispute arbiter in v1.
    pub admin: Pubkey,
    /// Receives protocol fees.
    pub treasury: Pubkey,
    /// The one token used for trading, bonds and payouts in every market.
    /// Set at initialization and never changed: existing vaults hold it.
    pub collateral_mint: Pubkey,
    pub fee_bps: u16,
    /// In collateral base units.
    pub default_bond: u64,
    /// In seconds.
    pub default_dispute_window: i64,
    pub bump: u8,
}

/// Fields to change; `None` keeps the current value. The admin is not here
/// because changing it needs the new admin's signature (see `UpdateConfig`),
/// and the collateral mint is not here because it can't change.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Default)]
pub struct UpdateConfigParams {
    pub treasury: Option<Pubkey>,
    pub fee_bps: Option<u16>,
    pub default_bond: Option<u64>,
    pub default_dispute_window: Option<i64>,
}

impl Config {
    pub fn apply(&mut self, params: UpdateConfigParams) {
        self.treasury = params.treasury.unwrap_or(self.treasury);
        self.fee_bps = params.fee_bps.unwrap_or(self.fee_bps);
        self.default_bond = params.default_bond.unwrap_or(self.default_bond);
        self.default_dispute_window = params
            .default_dispute_window
            .unwrap_or(self.default_dispute_window);
    }

    /// Checks every limit. Call after any change, before the handler returns.
    pub fn validate(&self) -> Result<()> {
        require!(
            self.admin != Pubkey::default() && self.treasury != Pubkey::default(),
            ForesightError::InvalidAddress
        );
        require!(self.fee_bps <= MAX_FEE_BPS, ForesightError::FeeTooHigh);
        require!(
            (MIN_BOND..=MAX_BOND).contains(&self.default_bond),
            ForesightError::BondOutOfRange
        );
        require!(
            (MIN_DISPUTE_WINDOW..=MAX_DISPUTE_WINDOW).contains(&self.default_dispute_window),
            ForesightError::DisputeWindowOutOfRange
        );
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid() -> Config {
        Config {
            admin: Pubkey::new_unique(),
            treasury: Pubkey::new_unique(),
            collateral_mint: Pubkey::new_unique(),
            fee_bps: 100,
            default_bond: 50_000_000,
            default_dispute_window: 3_600,
            bump: 255,
        }
    }

    #[track_caller]
    fn check(edit: impl FnOnce(&mut Config), expected: Option<ForesightError>) {
        let mut config = valid();
        edit(&mut config);
        assert_eq!(config.validate().err(), expected.map(Into::into));
    }

    #[test]
    fn accepts_values_at_the_limits() {
        check(|c| c.fee_bps = 0, None);
        check(|c| c.fee_bps = MAX_FEE_BPS, None);
        check(|c| c.default_bond = MIN_BOND, None);
        check(|c| c.default_bond = MAX_BOND, None);
        check(|c| c.default_dispute_window = MIN_DISPUTE_WINDOW, None);
        check(|c| c.default_dispute_window = MAX_DISPUTE_WINDOW, None);
    }

    #[test]
    fn rejects_values_past_the_limits() {
        use ForesightError::*;
        check(|c| c.fee_bps = MAX_FEE_BPS + 1, Some(FeeTooHigh));
        check(|c| c.default_bond = MIN_BOND - 1, Some(BondOutOfRange));
        check(|c| c.default_bond = MAX_BOND + 1, Some(BondOutOfRange));
        for window in [MIN_DISPUTE_WINDOW - 1, MAX_DISPUTE_WINDOW + 1, -1, i64::MIN] {
            check(
                |c| c.default_dispute_window = window,
                Some(DisputeWindowOutOfRange),
            );
        }
        check(|c| c.admin = Pubkey::default(), Some(InvalidAddress));
        check(|c| c.treasury = Pubkey::default(), Some(InvalidAddress));
    }

    #[test]
    fn collateral_mint_checks() {
        let mut mint = [0u8; 82];
        mint[44] = COLLATERAL_DECIMALS;
        mint[45] = 1;
        let owner = COLLATERAL_TOKEN_PROGRAM;
        assert!(is_valid_collateral_mint(&owner, &mint));

        assert!(!is_valid_collateral_mint(&Pubkey::new_unique(), &mint));
        assert!(!is_valid_collateral_mint(&owner, &[]));
        // Same owner and matching bytes, but the size of a token account.
        let mut token_account = [0u8; 165];
        token_account[..82].copy_from_slice(&mint);
        assert!(!is_valid_collateral_mint(&owner, &token_account));

        let mut wrong_decimals = mint;
        wrong_decimals[44] = 9;
        assert!(!is_valid_collateral_mint(&owner, &wrong_decimals));
        let mut uninitialized = mint;
        uninitialized[45] = 0;
        assert!(!is_valid_collateral_mint(&owner, &uninitialized));
    }

    #[test]
    fn apply_changes_only_the_given_fields() {
        let before = valid();
        let mut after = before.clone();
        after.apply(UpdateConfigParams::default());
        assert_eq!(after, before);

        after.apply(UpdateConfigParams {
            fee_bps: Some(7),
            ..Default::default()
        });
        assert_eq!(
            after,
            Config {
                fee_bps: 7,
                ..before
            }
        );
    }
}
