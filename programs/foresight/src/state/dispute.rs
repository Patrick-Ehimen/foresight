use anchor_lang::prelude::*;

use super::Answer;
use crate::{error::ForesightError, math::fee::fee};

/// A challenge to a market's proposal, at `["dispute", market]`. Its bond joins
/// the proposer's in the bond vault. Its progress is the market's status.
#[account]
#[derive(InitSpace, Debug, PartialEq, Eq)]
pub struct Dispute {
    pub market: Pubkey,
    pub disputer: Pubkey,
    /// In collateral base units. Always equal to the proposer's bond.
    pub bond: u64,
    pub created_at: i64,
    /// The arbiter can rule strictly before this time; from it on, anyone can
    /// expire the dispute.
    pub ruling_deadline: i64,
    pub bump: u8,
}

/// Who gets what from the two bonds of a dispute.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BondPayouts {
    pub proposer: u64,
    pub disputer: u64,
    pub fee: u64,
}

impl BondPayouts {
    /// The proposer wins only if the arbiter confirms the proposed outcome; any
    /// other outcome proves the disputer right. The winner takes both bonds,
    /// minus a fee on the loser's. If the market is invalid neither side was
    /// wrong, so both are refunded in full.
    pub fn new(bond: u64, fee_bps: u16, proposed: u8, ruling: Answer) -> Result<Self> {
        let Answer::Outcome(outcome) = ruling else {
            return Ok(Self {
                proposer: bond,
                disputer: bond,
                fee: 0,
            });
        };
        let fee = fee(bond, fee_bps)?;
        let prize = bond
            .checked_mul(2)
            .and_then(|both| both.checked_sub(fee))
            .ok_or(ForesightError::MathOverflow)?;
        let (proposer, disputer) = if outcome == proposed {
            (prize, 0)
        } else {
            (0, prize)
        };
        Ok(Self {
            proposer,
            disputer,
            fee,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::*;
    use proptest::prelude::*;

    #[test]
    fn winner_takes_both_bonds_minus_the_fee() {
        let payouts = |ruling| BondPayouts::new(1_000, 100, 1, ruling).unwrap();
        let expected = |proposer, disputer, fee| BondPayouts {
            proposer,
            disputer,
            fee,
        };
        assert_eq!(payouts(Answer::Outcome(1)), expected(1_990, 0, 10));
        assert_eq!(payouts(Answer::Outcome(0)), expected(0, 1_990, 10));
        assert_eq!(payouts(Answer::Outcome(2)), expected(0, 1_990, 10));
        assert_eq!(payouts(Answer::Invalid), expected(1_000, 1_000, 0));
    }

    proptest! {
        /// The vault holds exactly two bonds, so this both pays out in full and
        /// leaves nothing behind.
        #[test]
        fn payouts_add_up_to_both_bonds(
            bond in MIN_BOND..=MAX_BOND,
            fee_bps in 0..=MAX_FEE_BPS,
            proposed in 0..MAX_OUTCOMES,
            ruling in prop_oneof![
                Just(Answer::Invalid),
                (0..MAX_OUTCOMES).prop_map(Answer::Outcome),
            ],
        ) {
            let paid = BondPayouts::new(bond, fee_bps, proposed, ruling).unwrap();
            prop_assert_eq!(paid.proposer + paid.disputer + paid.fee, 2 * bond);
        }
    }
}
