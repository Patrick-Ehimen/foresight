use anchor_lang::prelude::*;

use crate::{constants::*, error::ForesightError};

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum MarketStatus {
    /// Trading, until `close_time`.
    Open,
    Closed,
    /// Has a proposal that can be disputed until its deadline.
    Proposed,
    /// Waiting for the arbiter.
    Disputed,
    /// The arbiter has ruled and the bonds are paid. Next is `finalize`, or
    /// `cancel_market` if the ruling was `Invalid`.
    Settled,
    Resolved,
    Cancelled,
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// The index of the winning outcome.
    Outcome(u8),
    /// The question has no right answer, for example because it is ambiguous.
    /// Only the arbiter can say so.
    Invalid,
}

/// The result of `Market::finalize`.
#[derive(Debug, PartialEq, Eq)]
pub struct Finalized {
    pub outcome: u8,
    /// What the bond vault still owes the proposer.
    pub bond_refund: u64,
}

/// One market, at `["market", creator, market_id]`.
///
/// Related PDAs: the collateral vault at `["vault", market]`, and the mint for
/// outcome `i` at `["outcome", market, [i]]`. The market PDA is the authority
/// of all of them. Only their bumps are stored, since the addresses follow.
#[account]
#[derive(InitSpace, Debug, PartialEq, Eq)]
pub struct Market {
    pub creator: Pubkey,
    /// Chosen by the creator; unique per creator.
    pub market_id: u64,
    /// Hash of the off-chain metadata (question, outcome names, sources).
    pub question_hash: [u8; 32],
    pub status: MarketStatus,
    pub close_time: i64,

    /// LMSR liquidity parameter `b`, in collateral base units.
    pub liquidity: u64,
    /// Outcome tokens sold and not yet redeemed, by outcome. Holders can burn
    /// tokens directly, so this is at least the mint's supply. Entries past `outcome_count` stay 0.
    pub quantities: [u64; MAX_OUTCOMES as usize],
    pub outcome_count: u8,

    /// Copied from `Config` at creation, so later config changes can't alter
    /// the terms of a market people already trade in.
    pub fee_bps: u16,
    pub bond: u64,
    pub dispute_window: i64,

    pub bump: u8,
    pub vault_bump: u8,
    pub outcome_mint_bumps: [u8; MAX_OUTCOMES as usize],

    /// Set once, by `settle_dispute` or an undisputed `finalize`. Only final
    /// for payouts when the status is `Resolved` or `Cancelled`.
    pub answer: Option<Answer>,
}

impl Market {
    /// Quantities of the outcomes that exist, without padding.
    pub fn active_quantities(&self) -> &[u64] {
        &self.quantities[..usize::from(self.outcome_count)]
    }

    pub fn outcome_mint_bump(&self, outcome: u8) -> Result<u8> {
        require!(outcome < self.outcome_count, ForesightError::InvalidOutcome);
        Ok(self.outcome_mint_bumps[usize::from(outcome)])
    }

    /// Trading stops at `close_time` even if nobody has closed the market yet.
    pub fn require_open(&self, now: i64) -> Result<()> {
        require!(
            self.status == MarketStatus::Open && now < self.close_time,
            ForesightError::MarketNotOpen
        );
        Ok(())
    }

    /// Open to Closed. Allowed from exactly the moment trading stops.
    pub fn close_trading(&mut self, now: i64) -> Result<()> {
        require!(
            self.status == MarketStatus::Open,
            ForesightError::MarketNotOpen
        );
        require!(now >= self.close_time, ForesightError::CloseTimeNotReached);
        self.status = MarketStatus::Closed;
        Ok(())
    }

    /// Closed to Proposed. Returns the dispute deadline.
    pub fn propose(&mut self, outcome: u8, now: i64) -> Result<i64> {
        require!(
            self.status == MarketStatus::Closed,
            ForesightError::MarketNotClosed
        );
        require!(outcome < self.outcome_count, ForesightError::InvalidOutcome);
        let deadline = now
            .checked_add(self.dispute_window)
            .ok_or(ForesightError::MathOverflow)?;
        self.status = MarketStatus::Proposed;
        Ok(deadline)
    }

    /// Proposed to Disputed. Allowed strictly before `deadline`. Returns the
    /// arbiter's deadline.
    pub fn dispute(&mut self, deadline: i64, now: i64) -> Result<i64> {
        require!(
            self.status == MarketStatus::Proposed,
            ForesightError::MarketNotProposed
        );
        require!(now < deadline, ForesightError::DisputeWindowEnded);
        let ruling_deadline = now
            .checked_add(RULING_WINDOW)
            .ok_or(ForesightError::MathOverflow)?;
        self.status = MarketStatus::Disputed;
        Ok(ruling_deadline)
    }

    /// Disputed to Settled, by a ruling made strictly before `deadline`.
    pub fn settle(&mut self, ruling: Answer, deadline: i64, now: i64) -> Result<()> {
        require!(
            self.status == MarketStatus::Disputed,
            ForesightError::MarketNotDisputed
        );
        require!(now < deadline, ForesightError::RulingWindowEnded);
        if let Answer::Outcome(outcome) = ruling {
            require!(outcome < self.outcome_count, ForesightError::InvalidOutcome);
        }
        self.answer = Some(ruling);
        self.status = MarketStatus::Settled;
        Ok(())
    }

    /// Disputed to Settled as invalid, from `deadline` on: without a ruling
    /// there is no trustworthy answer.
    pub fn expire(&mut self, deadline: i64, now: i64) -> Result<()> {
        require!(
            self.status == MarketStatus::Disputed,
            ForesightError::MarketNotDisputed
        );
        require!(now >= deadline, ForesightError::RulingWindowNotEnded);
        self.answer = Some(Answer::Invalid);
        self.status = MarketStatus::Settled;
        Ok(())
    }

    /// Settled to Cancelled, if the market is invalid.
    pub fn cancel(&mut self) -> Result<()> {
        require!(
            self.status == MarketStatus::Settled && self.answer == Some(Answer::Invalid),
            ForesightError::MarketNotCancellable
        );
        self.status = MarketStatus::Cancelled;
        Ok(())
    }

    /// Proposed or Settled to Resolved. An undisputed proposal wins from
    /// `deadline` on, exactly when disputing stops; a ruling needs no wait.
    pub fn finalize(&mut self, proposed: u8, deadline: i64, now: i64) -> Result<Finalized> {
        let finalized = match (self.status, self.answer) {
            (MarketStatus::Proposed, _) => {
                require!(now >= deadline, ForesightError::DisputeWindowNotEnded);
                Finalized {
                    outcome: proposed,
                    bond_refund: self.bond,
                }
            }
            (MarketStatus::Settled, Some(Answer::Outcome(outcome))) => Finalized {
                outcome,
                bond_refund: 0,
            },
            (MarketStatus::Settled, Some(Answer::Invalid)) => {
                return err!(ForesightError::MarketInvalid)
            }
            _ => return err!(ForesightError::MarketNotFinalizable),
        };
        self.answer = Some(Answer::Outcome(finalized.outcome));
        self.status = MarketStatus::Resolved;
        Ok(finalized)
    }

    /// Removes `amount` tokens of `outcome` from circulation and returns their
    /// payout. A cancelled market pays `1/n` per token, rounded down, which is
    /// what a complete set is worth split over its `n` tokens.
    pub fn redeem(&mut self, outcome: u8, amount: u64) -> Result<u64> {
        require!(outcome < self.outcome_count, ForesightError::InvalidOutcome);
        require!(amount > 0, ForesightError::ZeroAmount);
        let payout = match (self.status, self.answer) {
            (MarketStatus::Resolved, Some(Answer::Outcome(winner))) => {
                require!(outcome == winner, ForesightError::LosingOutcome);
                amount
            }
            (MarketStatus::Cancelled, _) => amount / u64::from(self.outcome_count),
            _ => return err!(ForesightError::MarketNotPayable),
        };
        // Don't burn tokens for nothing.
        require!(payout > 0, ForesightError::PayoutTooSmall);

        let quantity = &mut self.quantities[usize::from(outcome)];
        *quantity = quantity
            .checked_sub(amount)
            .ok_or(ForesightError::InsufficientQuantity)?;
        Ok(payout)
    }

    /// The most that `redeem` can still pay out in total.
    ///
    /// The vault always covers it. LMSR keeps at least `C(q)` in the vault, and
    /// `C(q) = b * ln(sum(exp(q_i / b)))` is at least `max(q)`, which is at
    /// least both `q_winner` and `sum(q) / n`. Rounding each payout down only
    /// lowers the total.
    pub fn owed(&self) -> Result<u64> {
        match (self.status, self.answer) {
            (MarketStatus::Resolved, Some(Answer::Outcome(winner))) => {
                Ok(self.quantities[usize::from(winner)])
            }
            (MarketStatus::Cancelled, _) => {
                let total: u128 = self
                    .active_quantities()
                    .iter()
                    .copied()
                    .map(u128::from)
                    .sum();
                u64::try_from(total / u128::from(self.outcome_count))
                    .map_err(|_| ForesightError::MathOverflow.into())
            }
            _ => err!(ForesightError::MarketNotPayable),
        }
    }

    /// Runs a CPI with the market PDA's signer seeds.
    pub(crate) fn with_signer<T>(&self, cpi: impl FnOnce(&[&[&[u8]]]) -> T) -> T {
        cpi(&[&[
            MARKET_SEED,
            self.creator.as_ref(),
            &self.market_id.to_le_bytes(),
            &[self.bump],
        ]])
    }
}

/// Checks the creator's choices. The outcome count is checked by
/// `required_deposit`, which can't be computed without it.
pub fn validate_market_terms(liquidity: u64, close_time: i64, now: i64) -> Result<()> {
    require!(
        (MIN_LIQUIDITY..=MAX_LIQUIDITY).contains(&liquidity),
        ForesightError::LiquidityOutOfRange
    );
    let duration = close_time
        .checked_sub(now)
        .ok_or(ForesightError::CloseTimeOutOfRange)?;
    require!(
        (MIN_MARKET_DURATION..=MAX_MARKET_DURATION).contains(&duration),
        ForesightError::CloseTimeOutOfRange
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::math::lmsr::{buy_cost, required_deposit};
    use proptest::prelude::*;

    const NOW: i64 = 1_800_000_000;

    const ALL_STATUSES: [MarketStatus; 7] = [
        MarketStatus::Open,
        MarketStatus::Closed,
        MarketStatus::Proposed,
        MarketStatus::Disputed,
        MarketStatus::Settled,
        MarketStatus::Resolved,
        MarketStatus::Cancelled,
    ];

    fn market(status: MarketStatus) -> Market {
        Market {
            creator: Pubkey::new_unique(),
            market_id: 1,
            question_hash: [0; 32],
            status,
            close_time: NOW,
            liquidity: MIN_LIQUIDITY,
            quantities: [0; MAX_OUTCOMES as usize],
            outcome_count: 3,
            fee_bps: 100,
            bond: MIN_BOND,
            dispute_window: 3_600,
            bump: 255,
            vault_bump: 255,
            outcome_mint_bumps: [255; MAX_OUTCOMES as usize],
            answer: None,
        }
    }

    #[test]
    fn only_open_markets_close() {
        for status in ALL_STATUSES {
            let mut market = market(status);
            let result = market.close_trading(NOW);
            if status == MarketStatus::Open {
                result.unwrap();
                assert_eq!(market.status, MarketStatus::Closed);
            } else {
                assert_eq!(result.err(), Some(ForesightError::MarketNotOpen.into()));
                assert_eq!(market.status, status);
            }
        }
    }

    /// At any time an open market can either trade or close, never both.
    #[test]
    fn closing_starts_when_trading_stops() {
        for now in [i64::MIN, NOW - 1, NOW, NOW + 1, i64::MAX] {
            let mut market = market(MarketStatus::Open);
            let tradable = market.require_open(now).is_ok();
            assert_eq!(market.close_trading(now).is_ok(), !tradable);
        }
    }

    #[test]
    fn only_closed_markets_take_proposals() {
        for status in ALL_STATUSES {
            let mut market = market(status);
            let result = market.propose(2, NOW);
            if status == MarketStatus::Closed {
                assert_eq!(result.unwrap(), NOW + 3_600);
                assert_eq!(market.status, MarketStatus::Proposed);
            } else {
                assert_eq!(result.err(), Some(ForesightError::MarketNotClosed.into()));
                assert_eq!(market.status, status);
            }
        }
    }

    #[test]
    fn only_proposed_markets_can_be_disputed() {
        for status in ALL_STATUSES {
            let mut market = market(status);
            let result = market.dispute(NOW, NOW - 1);
            if status == MarketStatus::Proposed {
                assert_eq!(result.unwrap(), NOW - 1 + RULING_WINDOW);
                assert_eq!(market.status, MarketStatus::Disputed);
            } else {
                assert_eq!(result.err(), Some(ForesightError::MarketNotProposed.into()));
                assert_eq!(market.status, status);
            }
        }
    }

    /// At any time a proposal can be either disputed or finalized, never both.
    #[test]
    fn finalizing_starts_when_disputing_stops() {
        for now in [i64::MIN, NOW - 1, NOW, NOW + 1, i64::MAX] {
            let disputable = market(MarketStatus::Proposed).dispute(NOW, now).is_ok();
            let result = market(MarketStatus::Proposed).finalize(1, NOW, now);
            assert_eq!(result.is_ok(), !disputable);
        }
    }

    #[test]
    fn only_disputed_markets_settle() {
        for status in ALL_STATUSES {
            let mut market = market(status);
            let result = market.settle(Answer::Invalid, NOW, NOW - 1);
            if status == MarketStatus::Disputed {
                result.unwrap();
                assert_eq!(market.status, MarketStatus::Settled);
                assert_eq!(market.answer, Some(Answer::Invalid));
            } else {
                assert_eq!(result.err(), Some(ForesightError::MarketNotDisputed.into()));
                assert_eq!((market.status, market.answer), (status, None));
            }
        }
        let mut market = market(MarketStatus::Disputed);
        assert_eq!(
            market.settle(Answer::Outcome(3), NOW, NOW - 1).err(),
            Some(ForesightError::InvalidOutcome.into())
        );
    }

    /// At any time a dispute can be either ruled on or expired, never both.
    #[test]
    fn expiring_starts_when_ruling_stops() {
        for now in [i64::MIN, NOW - 1, NOW, NOW + 1, i64::MAX] {
            let ruling = Answer::Outcome(0);
            let can_rule = market(MarketStatus::Disputed)
                .settle(ruling, NOW, now)
                .is_ok();
            let mut market = market(MarketStatus::Disputed);
            assert_eq!(market.expire(NOW, now).is_ok(), !can_rule);
            if !can_rule {
                assert_eq!(market.status, MarketStatus::Settled);
                assert_eq!(market.answer, Some(Answer::Invalid));
            }
        }
        for status in ALL_STATUSES {
            let result = market(status).expire(NOW, NOW);
            assert_eq!(result.is_ok(), status == MarketStatus::Disputed);
        }
    }

    #[test]
    fn only_settled_invalid_markets_cancel() {
        for status in ALL_STATUSES {
            for answer in [None, Some(Answer::Outcome(0)), Some(Answer::Invalid)] {
                let mut market = market(status);
                market.answer = answer;
                let allowed = status == MarketStatus::Settled && answer == Some(Answer::Invalid);
                assert_eq!(market.cancel().is_ok(), allowed);
                let expected = if allowed {
                    MarketStatus::Cancelled
                } else {
                    status
                };
                assert_eq!(market.status, expected);
            }
        }
    }

    #[test]
    fn only_final_markets_pay() {
        for status in ALL_STATUSES {
            let mut market = market(status);
            market.quantities[0] = 9;
            market.answer = Some(match status {
                MarketStatus::Cancelled => Answer::Invalid,
                _ => Answer::Outcome(0),
            });
            let expected = match status {
                MarketStatus::Resolved => 9,
                MarketStatus::Cancelled => 3,
                _ => {
                    let error = Some(ForesightError::MarketNotPayable.into());
                    assert_eq!(market.owed().err(), error);
                    assert_eq!(market.redeem(0, 9).err(), error);
                    assert_eq!(market.quantities[0], 9);
                    continue;
                }
            };
            assert_eq!(market.owed().unwrap(), expected);
            assert_eq!(market.redeem(0, 9).unwrap(), expected);
            assert_eq!(market.owed().unwrap(), 0);
        }
    }

    proptest! {
        /// Whatever was traded and however holders split their redemptions, the
        /// vault covers what is owed, even once the creator has withdrawn
        /// everything else.
        #[test]
        fn the_vault_covers_every_redemption(
            outcome_count in MIN_OUTCOMES..=MAX_OUTCOMES,
            liquidity in MIN_LIQUIDITY..=1_000 * MIN_LIQUIDITY,
            buys in prop::collection::vec((any::<u8>(), 1..=50 * MIN_LIQUIDITY), 1..12),
            winner in prop::option::of(any::<u8>()),
            chunks in prop::collection::vec(1..=20 * MIN_LIQUIDITY, 1..8),
        ) {
            let mut market = market(MarketStatus::Open);
            market.outcome_count = outcome_count;
            market.liquidity = liquidity;
            let mut vault = required_deposit(liquidity, outcome_count).unwrap();
            for (outcome, amount) in buys {
                let outcome = usize::from(outcome % outcome_count);
                vault += buy_cost(market.active_quantities(), liquidity, outcome, amount).unwrap();
                market.quantities[outcome] += amount;
            }
            (market.status, market.answer) = match winner {
                Some(w) => (MarketStatus::Resolved, Some(Answer::Outcome(w % outcome_count))),
                None => (MarketStatus::Cancelled, Some(Answer::Invalid)),
            };

            prop_assert!(market.owed().unwrap() <= vault);
            vault = market.owed().unwrap();

            let mut chunks = chunks.into_iter().cycle();
            for outcome in 0..outcome_count {
                while market.quantities[usize::from(outcome)] > 0 {
                    let left = market.quantities[usize::from(outcome)];
                    let Ok(payout) = market.redeem(outcome, chunks.next().unwrap().min(left)) else {
                        break; // A losing outcome, or a remainder worth nothing.
                    };
                    prop_assert!(payout <= vault);
                    vault -= payout;
                    prop_assert!(market.owed().unwrap() <= vault);
                }
            }
        }
    }

    #[test]
    fn only_undisputed_or_settled_markets_finalize() {
        for status in ALL_STATUSES {
            let mut market = market(status);
            // The arbiter ruled against the proposed outcome, 1.
            if status == MarketStatus::Settled {
                market.answer = Some(Answer::Outcome(2));
            }
            let before = market.answer;
            let result = market.finalize(1, NOW, NOW);
            let expected = match status {
                MarketStatus::Proposed => (1, MIN_BOND),
                MarketStatus::Settled => (2, 0),
                _ => {
                    assert_eq!(
                        result.err(),
                        Some(ForesightError::MarketNotFinalizable.into())
                    );
                    assert_eq!((market.status, market.answer), (status, before));
                    continue;
                }
            };
            let finalized = result.unwrap();
            assert_eq!((finalized.outcome, finalized.bond_refund), expected);
            assert_eq!(market.status, MarketStatus::Resolved);
            assert_eq!(market.answer, Some(Answer::Outcome(expected.0)));
        }
    }

    #[test]
    fn invalid_markets_never_finalize() {
        let mut market = market(MarketStatus::Settled);
        market.answer = Some(Answer::Invalid);
        assert_eq!(
            market.finalize(1, NOW, i64::MAX).err(),
            Some(ForesightError::MarketInvalid.into())
        );
        assert_eq!(market.status, MarketStatus::Settled);
    }

    #[test]
    fn rejects_unknown_outcomes_and_overflowing_deadlines() {
        let mut market = market(MarketStatus::Closed);
        assert_eq!(
            market.propose(3, NOW).err(),
            Some(ForesightError::InvalidOutcome.into())
        );
        assert_eq!(
            market.propose(0, i64::MAX).err(),
            Some(ForesightError::MathOverflow.into())
        );
        assert_eq!(market.status, MarketStatus::Closed);
    }

    #[test]
    fn accepts_terms_at_the_limits() {
        for liquidity in [MIN_LIQUIDITY, MAX_LIQUIDITY] {
            for duration in [MIN_MARKET_DURATION, MAX_MARKET_DURATION] {
                validate_market_terms(liquidity, NOW + duration, NOW).unwrap();
            }
        }
    }

    #[test]
    fn rejects_terms_past_the_limits() {
        for liquidity in [0, MIN_LIQUIDITY - 1, MAX_LIQUIDITY + 1] {
            assert_eq!(
                validate_market_terms(liquidity, NOW + 3_600, NOW).err(),
                Some(ForesightError::LiquidityOutOfRange.into())
            );
        }
        for close_time in [
            NOW + MIN_MARKET_DURATION - 1,
            NOW + MAX_MARKET_DURATION + 1,
            NOW - 1,
            i64::MIN,
            i64::MAX,
        ] {
            assert_eq!(
                validate_market_terms(MIN_LIQUIDITY, close_time, NOW).err(),
                Some(ForesightError::CloseTimeOutOfRange.into())
            );
        }
    }
}
