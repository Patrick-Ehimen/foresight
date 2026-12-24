//! Logarithmic market scoring rule (LMSR).
//!
//! Cost function: `C(q) = b * ln(sum(exp(q_i / b)))`, where `q_i` is the number
//! of outcome-`i` tokens sold and `b` is the liquidity parameter.

use anchor_lang::prelude::*;

use crate::{
    constants::{MAX_OUTCOMES, MIN_OUTCOMES},
    error::ForesightError,
};

const SCALE: u128 = 1_000_000_000_000_000_000;

/// `ln(n) * 1e18` for n = 2..=8, each rounded up.
const LN_CEIL: [u128; (MAX_OUTCOMES - MIN_OUTCOMES + 1) as usize] = [
    693_147_180_559_945_310,
    1_098_612_288_668_109_692,
    1_386_294_361_119_890_619,
    1_609_437_912_434_100_375,
    1_791_759_469_228_055_001,
    1_945_910_149_055_313_306,
    2_079_441_541_679_835_929,
];

/// Collateral the creator must deposit: `b * ln(n)`, rounded up.
///
/// This is the most the market maker can lose. Traders have paid
/// `C(q) - C(0)` in total and are owed at most `max(q_i)`. Since
/// `C(q) >= max(q_i)` and `C(0) = b * ln(n)`, a vault that starts with
/// `b * ln(n)` always covers the payout.
pub fn required_deposit(liquidity: u64, outcome_count: u8) -> Result<u64> {
    require!(
        (MIN_OUTCOMES..=MAX_OUTCOMES).contains(&outcome_count),
        ForesightError::OutcomeCountOutOfRange
    );
    let ln = LN_CEIL[usize::from(outcome_count - MIN_OUTCOMES)];
    let deposit = u128::from(liquidity)
        .checked_mul(ln)
        .ok_or(ForesightError::MathOverflow)?
        .div_ceil(SCALE);
    u64::try_from(deposit).map_err(|_| ForesightError::MathOverflow.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::{MAX_LIQUIDITY, MIN_LIQUIDITY};

    #[test]
    fn ln_table_matches_float_ln() {
        for n in MIN_OUTCOMES..=MAX_OUTCOMES {
            let table = LN_CEIL[usize::from(n - MIN_OUTCOMES)] as f64 / SCALE as f64;
            assert!((table - f64::from(n).ln()).abs() < 1e-15, "n = {n}");
        }
    }

    #[test]
    fn deposit_is_b_ln_n_rounded_up() {
        // 100 tokens: 69.3147180559... and 207.9441541679...
        assert_eq!(required_deposit(100_000_000, 2).unwrap(), 69_314_719);
        assert_eq!(required_deposit(100_000_000, 8).unwrap(), 207_944_155);
        assert_eq!(required_deposit(1, 2).unwrap(), 1);
        for liquidity in [MIN_LIQUIDITY, 123_456_789, MAX_LIQUIDITY] {
            for n in MIN_OUTCOMES..=MAX_OUTCOMES {
                let excess = required_deposit(liquidity, n).unwrap() as f64
                    - liquidity as f64 * f64::from(n).ln();
                // Allow for float error at the top of the range.
                assert!(
                    (-0.001..1.001).contains(&excess),
                    "b = {liquidity}, n = {n}"
                );
            }
        }
    }

    #[test]
    fn rejects_bad_outcome_counts_and_overflow() {
        for n in [0, 1, 9, 255] {
            assert_eq!(
                required_deposit(MIN_LIQUIDITY, n).err(),
                Some(ForesightError::OutcomeCountOutOfRange.into())
            );
        }
        assert_eq!(
            required_deposit(u64::MAX, 8).err(),
            Some(ForesightError::MathOverflow.into())
        );
    }
}
