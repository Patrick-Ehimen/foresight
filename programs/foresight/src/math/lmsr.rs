//! Logarithmic market scoring rule (LMSR).
//!
//! Cost function: `C(q) = b * ln(sum(exp(q_i / b)))`, where `q_i` is the number
//! of outcome-`i` tokens sold and `b` is the liquidity parameter. A trade from
//! `q` to `q'` costs `C(q') - C(q)`, and the price of outcome `i` is
//! `exp(q_i / b) / sum(exp(q_j / b))`.
//!
//! `exp(q_i / b)` overflows quickly, so everything is computed relative to the
//! largest quantity `m`:
//!
//! ```text
//! C(q) = m + b * ln(sum(exp(-(m - q_i) / b)))
//! ```
//!
//! Each term is then in `[0, 1]` and the sum in `[1, n]`.
//!
//! # Solvency
//!
//! The vault always covers the worst-case payout, `max(q_i)`:
//!
//! - It starts with at least `C(0) = b * ln(n)` (`required_deposit`).
//! - A buy pays at least, and a sell receives at most, the exact change in `C`.
//!   Both add the full error bound of the approximation before rounding.
//! - So the vault always holds at least `C(q)`, and `C(q) >= max(q_i)`.

use anchor_lang::prelude::*;

use crate::{
    constants::{MAX_OUTCOMES, MIN_OUTCOMES},
    error::ForesightError,
    math::fixed_point::{exp_neg, ln, EXP_CUTOFF, EXP_MAX_ERROR, LN_MAX_ERROR, ONE},
};

/// Prices are fractions of this: 1e18 is a price of 1.
pub const PRICE_SCALE: u64 = 1_000_000_000_000_000_000;

/// Error bound of `ln(sum(...))`, in ulps. The largest term is exactly 1, so
/// at most n - 1 terms carry an error, and as the sum is at least 1, `ln` does
/// not magnify it. Doubled as a safety margin; even so it is worth less than
/// 0.00001 base units at the maximum liquidity.
const LN_SUM_MAX_ERROR: u128 = 2 * ((MAX_OUTCOMES as u128 - 1) * EXP_MAX_ERROR + LN_MAX_ERROR);

/// `ln(n)` in Q64.64 for n = 2..=8, each rounded up.
const LN_CEIL: [u128; (MAX_OUTCOMES - MIN_OUTCOMES + 1) as usize] = [
    12_786_308_645_202_655_660,
    20_265_819_725_292_939_639,
    25_572_617_290_405_311_320,
    29_688_889_273_197_213_360,
    33_052_128_370_495_595_299,
    35_895_706_510_057_370_951,
    38_358_925_935_607_966_980,
];

/// Collateral the creator must deposit: `b * ln(n)`, rounded up. This is the
/// most the market maker can lose.
pub fn required_deposit(liquidity: u64, outcome_count: u8) -> Result<u64> {
    require!(
        (MIN_OUTCOMES..=MAX_OUTCOMES).contains(&outcome_count),
        ForesightError::OutcomeCountOutOfRange
    );
    let ln = LN_CEIL[usize::from(outcome_count - MIN_OUTCOMES)];
    let deposit = u128::from(liquidity)
        .checked_mul(ln)
        .ok_or(ForesightError::MathOverflow)?
        .div_ceil(ONE);
    u64::try_from(deposit).map_err(|_| ForesightError::MathOverflow.into())
}

/// Collateral to pay for `amount` tokens of `outcome`, rounded up. Before fees.
///
/// `quantities` has one entry per outcome of the market, without padding.
pub fn buy_cost(quantities: &[u64], liquidity: u64, outcome: usize, amount: u64) -> Result<u64> {
    let after = with_quantity(quantities, outcome, |q| {
        q.checked_add(amount).ok_or(ForesightError::MathOverflow)
    })?;
    let cost = cost(&after[..quantities.len()], liquidity)?
        .checked_add(trade_margin(liquidity)?)
        .and_then(|after| after.checked_sub(cost(quantities, liquidity).ok()?))
        .ok_or(ForesightError::MathOverflow)?;
    u64::try_from(cost.div_ceil(ONE)).map_err(|_| ForesightError::MathOverflow.into())
}

/// Collateral received for selling `amount` tokens of `outcome`, rounded down.
/// Before fees. Zero if the tokens are worth less than one base unit.
pub fn sell_proceeds(
    quantities: &[u64],
    liquidity: u64,
    outcome: usize,
    amount: u64,
) -> Result<u64> {
    let after = with_quantity(quantities, outcome, |q| {
        q.checked_sub(amount)
            .ok_or(ForesightError::InsufficientQuantity)
    })?;
    let floor = cost(&after[..quantities.len()], liquidity)?
        .checked_add(trade_margin(liquidity)?)
        .ok_or(ForesightError::MathOverflow)?;
    let proceeds = cost(quantities, liquidity)?.saturating_sub(floor) / ONE;
    u64::try_from(proceeds).map_err(|_| ForesightError::MathOverflow.into())
}

/// Current price of each outcome, scaled by `PRICE_SCALE`; unused entries are 0.
///
/// Each is rounded down, so they add up to slightly less than 1. For display:
/// trades are priced with `buy_cost` and `sell_proceeds`.
pub fn prices(quantities: &[u64], liquidity: u64) -> Result<[u64; MAX_OUTCOMES as usize]> {
    let terms = relative_exps(quantities, liquidity)?;
    let sum: u128 = terms.iter().sum();
    let mut prices = [0; MAX_OUTCOMES as usize];
    for (price, term) in prices.iter_mut().zip(terms) {
        // term <= 2^64 and PRICE_SCALE < 2^60; a term is at most the sum, so
        // the result is at most PRICE_SCALE.
        *price = (term * u128::from(PRICE_SCALE) / sum) as u64;
    }
    Ok(prices)
}

/// `C(q)` in Q64.64 base units, within `liquidity * LN_SUM_MAX_ERROR`.
fn cost(quantities: &[u64], liquidity: u64) -> Result<u128> {
    let sum = relative_exps(quantities, liquidity)?.iter().sum();
    let max = quantities.iter().copied().max().unwrap_or(0);
    u128::from(liquidity)
        .checked_mul(ln(sum))
        .and_then(|cost| cost.checked_add(u128::from(max) << 64))
        .ok_or_else(|| ForesightError::MathOverflow.into())
}

/// Covers the error of the two `cost` calls behind one trade.
fn trade_margin(liquidity: u64) -> Result<u128> {
    u128::from(liquidity)
        .checked_mul(2 * LN_SUM_MAX_ERROR)
        .ok_or_else(|| ForesightError::MathOverflow.into())
}

/// `exp(-(max(q) - q_i) / b)` for each outcome. The largest is exactly 1.
fn relative_exps(quantities: &[u64], liquidity: u64) -> Result<[u128; MAX_OUTCOMES as usize]> {
    require!(
        (usize::from(MIN_OUTCOMES)..=usize::from(MAX_OUTCOMES)).contains(&quantities.len()),
        ForesightError::OutcomeCountOutOfRange
    );
    require!(liquidity > 0, ForesightError::LiquidityOutOfRange);
    let liquidity = u128::from(liquidity);
    let max = quantities.iter().copied().max().unwrap_or(0);

    let mut terms = [0; MAX_OUTCOMES as usize];
    for (term, quantity) in terms.iter_mut().zip(quantities) {
        let distance = u128::from(max - quantity);
        // Skip the division when the result would be 0 anyway.
        if distance < EXP_CUTOFF * liquidity {
            *term = exp_neg((distance << 64) / liquidity);
        }
    }
    Ok(terms)
}

/// Copies `quantities` with one entry changed.
fn with_quantity(
    quantities: &[u64],
    outcome: usize,
    change: impl FnOnce(u64) -> std::result::Result<u64, ForesightError>,
) -> Result<[u64; MAX_OUTCOMES as usize]> {
    require!(
        quantities.len() <= usize::from(MAX_OUTCOMES),
        ForesightError::OutcomeCountOutOfRange
    );
    require!(outcome < quantities.len(), ForesightError::InvalidOutcome);
    let mut after = [0; MAX_OUTCOMES as usize];
    after[..quantities.len()].copy_from_slice(quantities);
    after[outcome] = change(after[outcome])?;
    Ok(after)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::{MAX_LIQUIDITY, MIN_LIQUIDITY};
    use proptest::prelude::*;

    #[test]
    fn deposit_is_b_ln_n_rounded_up() {
        // 100 tokens: 69.3147180559... and 207.9441541679...
        assert_eq!(required_deposit(100_000_000, 2).unwrap(), 69_314_719);
        assert_eq!(required_deposit(100_000_000, 8).unwrap(), 207_944_155);
        assert_eq!(required_deposit(1, 2).unwrap(), 1);
        for n in MIN_OUTCOMES..=MAX_OUTCOMES {
            // The table agrees with `ln`, and is rounded up.
            let table = LN_CEIL[usize::from(n - MIN_OUTCOMES)];
            assert!(table.abs_diff(ln(u128::from(n) * ONE)) <= LN_MAX_ERROR + 1);
            assert!(table as f64 / ONE as f64 >= f64::from(n).ln() - 1e-15);
        }
    }

    #[test]
    fn deposit_rejects_bad_outcome_counts_and_overflow() {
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

    #[test]
    fn matches_known_trades() {
        const B: u64 = 100_000_000;
        assert_eq!(
            prices(&[0, 0], B).unwrap()[..3],
            [PRICE_SCALE / 2, PRICE_SCALE / 2, 0]
        );
        // C([100, 0]) - C([0, 0]) = 100 * (ln(e + 1) - ln(2)) = 62.0114506958...
        assert_eq!(buy_cost(&[0, 0], B, 0, B).unwrap(), 62_011_451);
        assert_eq!(sell_proceeds(&[B, 0], B, 0, B).unwrap(), 62_011_450);
        // e / (e + 1) = 0.731058578630004879...
        let price = prices(&[B, 0], B).unwrap()[0];
        assert!(price.abs_diff(731_058_578_630_004_879) <= 2);
    }

    #[test]
    fn rejects_invalid_trades() {
        let overflow = Some(ForesightError::MathOverflow.into());
        assert_eq!(
            buy_cost(&[0, 0], MIN_LIQUIDITY, 2, 1).err(),
            Some(ForesightError::InvalidOutcome.into())
        );
        // More than was ever sold.
        assert_eq!(
            sell_proceeds(&[5, 9], MIN_LIQUIDITY, 0, 6).err(),
            Some(ForesightError::InsufficientQuantity.into())
        );
        assert_eq!(
            buy_cost(&[u64::MAX, 0], MIN_LIQUIDITY, 0, 1).err(),
            overflow
        );
        assert_eq!(
            prices(&[0, 0], 0).err(),
            Some(ForesightError::LiquidityOutOfRange.into())
        );
    }

    /// An amount from dust to 30 times the liquidity.
    fn scale(liquidity: u64, millionths: u64) -> u64 {
        (u128::from(liquidity) * u128::from(millionths) / 1_000_000).max(1) as u64
    }

    fn millionths() -> impl Strategy<Value = u64> {
        prop_oneof![0..10u64, 0..10_000u64, 0..1_000_000u64, 0..30_000_000u64]
    }

    fn liquidity() -> impl Strategy<Value = u64> {
        prop_oneof![
            Just(MIN_LIQUIDITY),
            Just(MAX_LIQUIDITY),
            MIN_LIQUIDITY..1_000_000_000,
            MIN_LIQUIDITY..=MAX_LIQUIDITY,
        ]
    }

    /// Liquidity, quantities, an outcome and a trade amount.
    fn trade() -> impl Strategy<Value = (u64, Vec<u64>, usize, u64)> {
        (
            liquidity(),
            prop::collection::vec(millionths(), 2..=8),
            any::<prop::sample::Index>(),
            millionths(),
        )
            .prop_map(|(b, q, outcome, amount)| {
                let outcome = outcome.index(q.len());
                let q = q.into_iter().map(|q| scale(b, q)).collect();
                (b, q, outcome, scale(b, amount))
            })
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(3_000))]

        #[test]
        fn prices_sum_to_one((b, q, _, _) in trade()) {
            let sum: u64 = prices(&q, b).unwrap().iter().sum();
            // Rounding down loses less than 1 per outcome.
            prop_assert!(sum <= PRICE_SCALE && PRICE_SCALE - sum < 8);
        }

        #[test]
        fn buying_moves_prices_the_right_way((b, mut q, outcome, amount) in trade()) {
            let before = prices(&q, b).unwrap();
            q[outcome] += amount;
            let after = prices(&q, b).unwrap();
            // Approximation error, as a fraction of PRICE_SCALE.
            let tolerance = 10;
            for i in 0..q.len() {
                if i == outcome {
                    prop_assert!(after[i] + tolerance >= before[i]);
                } else {
                    prop_assert!(after[i] <= before[i] + tolerance);
                }
            }
        }

        /// The average price paid lies between the prices before and after.
        #[test]
        fn cost_is_between_the_marginal_prices((b, mut q, outcome, amount) in trade()) {
            let cost = buy_cost(&q, b, outcome, amount).unwrap();
            let value = |price: u64| u128::from(price) * u128::from(amount) / u128::from(PRICE_SCALE);
            let before = prices(&q, b).unwrap()[outcome];
            q[outcome] += amount;
            let after = prices(&q, b).unwrap()[outcome];
            prop_assert!(cost >= 1);
            prop_assert!(u128::from(cost) + 1 >= value(before));
            prop_assert!(u128::from(cost) <= value(after) + 2);
        }

        #[test]
        fn buying_then_selling_never_profits((b, mut q, outcome, amount) in trade()) {
            let cost = buy_cost(&q, b, outcome, amount).unwrap();
            q[outcome] += amount;
            let proceeds = sell_proceeds(&q, b, outcome, amount).unwrap();
            prop_assert!(proceeds < cost);
            // Rounding costs the trader at most 2 base units.
            prop_assert!(cost - proceeds <= 2);
        }

        #[test]
        fn splitting_a_buy_never_saves((b, mut q, outcome, amount) in trade(), part in 0.0..1.0f64) {
            let first = (amount as f64 * part) as u64;
            let whole = buy_cost(&q, b, outcome, amount).unwrap();
            let mut split = buy_cost(&q, b, outcome, first).unwrap();
            q[outcome] += first;
            split += buy_cost(&q, b, outcome, amount - first).unwrap();
            prop_assert!(split >= whole);
        }

        /// One token of every outcome always pays out 1, so it must cost 1.
        #[test]
        fn a_complete_set_costs_its_payout((b, mut q, _, amount) in trade()) {
            let mut total = 0;
            for i in 0..q.len() {
                total += buy_cost(&q, b, i, amount).unwrap();
                q[i] += amount;
            }
            prop_assert!(total >= amount && total - amount <= q.len() as u64);
        }

        /// Any input gives a value or an error, never a panic.
        #[test]
        fn never_panics(
            b in any::<u64>(),
            q in prop::collection::vec(any::<u64>(), 0..10),
            outcome in 0..10usize,
            amount in any::<u64>(),
        ) {
            let _ = prices(&q, b);
            let _ = buy_cost(&q, b, outcome, amount);
            let _ = sell_proceeds(&q, b, outcome, amount);
        }
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(1_000))]

        /// The key safety property: after any sequence of trades, the vault
        /// covers the payout whichever outcome wins, and once every token is
        /// sold back it still holds the creator's deposit.
        #[test]
        fn vault_always_covers_the_payout(
            b in liquidity(),
            n in MIN_OUTCOMES..=MAX_OUTCOMES,
            trades in prop::collection::vec(
                (any::<prop::sample::Index>(), any::<bool>(), millionths()),
                1..60,
            ),
        ) {
            let deposit = required_deposit(b, n).unwrap();
            let mut vault = deposit;
            let mut q = vec![0u64; usize::from(n)];
            for (outcome, is_buy, amount) in trades {
                let i = outcome.index(q.len());
                let amount = scale(b, amount);
                if is_buy {
                    vault += buy_cost(&q, b, i, amount).unwrap();
                    q[i] += amount;
                } else {
                    let amount = amount.min(q[i]);
                    vault -= sell_proceeds(&q, b, i, amount).unwrap();
                    q[i] -= amount;
                }
                prop_assert!(vault >= *q.iter().max().unwrap());
            }
            for i in 0..q.len() {
                vault -= sell_proceeds(&q, b, i, q[i]).unwrap();
                q[i] = 0;
            }
            prop_assert!(vault >= deposit);
        }
    }
}
