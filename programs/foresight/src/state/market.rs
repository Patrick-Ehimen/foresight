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
    /// Outcome tokens sold, by outcome. Entries past `outcome_count` stay 0.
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

    /// Proposed to Disputed. Allowed strictly before `deadline`.
    pub fn dispute(&mut self, deadline: i64, now: i64) -> Result<()> {
        require!(
            self.status == MarketStatus::Proposed,
            ForesightError::MarketNotProposed
        );
        require!(now < deadline, ForesightError::DisputeWindowEnded);
        self.status = MarketStatus::Disputed;
        Ok(())
    }

    /// Disputed to Settled.
    pub fn settle(&mut self, ruling: Answer) -> Result<()> {
        require!(
            self.status == MarketStatus::Disputed,
            ForesightError::MarketNotDisputed
        );
        if let Answer::Outcome(outcome) = ruling {
            require!(outcome < self.outcome_count, ForesightError::InvalidOutcome);
        }
        self.answer = Some(ruling);
        self.status = MarketStatus::Settled;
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
                result.unwrap();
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
            let result = market.settle(Answer::Invalid);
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
            market.settle(Answer::Outcome(3)).err(),
            Some(ForesightError::InvalidOutcome.into())
        );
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
