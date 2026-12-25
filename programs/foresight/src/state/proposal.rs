use anchor_lang::prelude::*;

/// The proposed answer to a market, at `["proposal", market]`.
///
/// Its bond is held in the token account at `["bond_vault", market]`, whose
/// authority is the market PDA.
#[account]
#[derive(InitSpace, Debug, PartialEq, Eq)]
pub struct Proposal {
    pub market: Pubkey,
    /// Gets the bond back if the answer stands.
    pub proposer: Pubkey,
    pub outcome: u8,
    /// In collateral base units.
    pub bond: u64,
    pub proposed_at: i64,
    /// Disputes are accepted strictly before this time; from it on, an
    /// undisputed proposal can be finalized.
    pub dispute_deadline: i64,
    pub bump: u8,
    pub bond_vault_bump: u8,
}
