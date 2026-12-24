use anchor_lang::prelude::*;

use crate::error::ForesightError;

const BPS_DENOMINATOR: u128 = 10_000;

/// Protocol fee on `amount`, rounded up. Never more than `amount` as long as
/// `fee_bps` is at most 10,000, which `Config` guarantees.
pub fn fee(amount: u64, fee_bps: u16) -> Result<u64> {
    // u64 * u16 always fits in u128.
    let fee = (u128::from(amount) * u128::from(fee_bps)).div_ceil(BPS_DENOMINATOR);
    u64::try_from(fee).map_err(|_| ForesightError::MathOverflow.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::MAX_FEE_BPS;

    #[test]
    fn rounds_up() {
        assert_eq!(fee(10_000, 100).unwrap(), 100);
        assert_eq!(fee(10_001, 100).unwrap(), 101);
        assert_eq!(fee(1, 1).unwrap(), 1);
        assert_eq!(fee(0, MAX_FEE_BPS).unwrap(), 0);
        assert_eq!(fee(u64::MAX, 0).unwrap(), 0);
    }

    #[test]
    fn never_exceeds_the_amount() {
        for amount in [0, 1, 2, 19, 20, 21, 1_000_000, u64::MAX] {
            assert!(fee(amount, MAX_FEE_BPS).unwrap() <= amount);
        }
    }
}
