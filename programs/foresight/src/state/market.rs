use anchor_lang::prelude::*;

use crate::{constants::*, error::ForesightError};

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum MarketStatus {
    /// Trading, until `close_time`.
    Open,
    Closed,
    Proposed,
    Disputed,
    Resolved,
    Cancelled,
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
