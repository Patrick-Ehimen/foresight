//! A market taken through resolution, shared by the resolution and payout tests.

use {
    super::*,
    anchor_lang::prelude::Clock,
    anchor_spl::token,
    foresight::{Answer, BOND_VAULT_SEED, DISPUTE_SEED, PROPOSAL_SEED},
};

pub const START_BALANCE: u64 = 1_000_000_000;
/// Set by `common::params`.
pub const BOND: u64 = 50_000_000;
pub const DISPUTE_WINDOW: i64 = 3_600;
/// 1% of the bond.
pub const FEE: u64 = 500_000;

/// One of the `Env::send*` methods, which differ in who signs.
pub type Send = fn(&mut Env, Instruction) -> Result<Vec<String>, Vec<String>>;

pub struct Env {
    pub svm: LiteSVM,
    pub admin: Keypair,
    pub market: Pubkey,
    /// Has no role in the market.
    pub proposer: Keypair,
    pub proposer_collateral: Pubkey,
    pub disputer: Keypair,
    pub disputer_collateral: Pubkey,
    pub treasury_collateral: Pubkey,
}

/// An open three-outcome market, and a funded proposer and disputer.
pub fn env() -> Env {
    let (mut svm, admin) = setup_initialized();
    let market = new_market(&mut svm, &admin, 1);
    let proposer = funded(&mut svm);
    let proposer_collateral =
        token_account(&mut svm, COLLATERAL_MINT, proposer.pubkey(), START_BALANCE);
    let disputer = funded(&mut svm);
    let disputer_collateral =
        token_account(&mut svm, COLLATERAL_MINT, disputer.pubkey(), START_BALANCE);
    let treasury = load_config(&svm).treasury;
    let treasury_collateral = token_account(&mut svm, COLLATERAL_MINT, treasury, 0);
    Env {
        svm,
        admin,
        market,
        proposer,
        proposer_collateral,
        disputer,
        disputer_collateral,
        treasury_collateral,
    }
}

pub fn new_market(svm: &mut LiteSVM, creator: &Keypair, market_id: u64) -> Pubkey {
    let collateral = token_account(svm, COLLATERAL_MINT, creator.pubkey(), START_BALANCE);
    let params = CreateMarketParams {
        market_id,
        question_hash: [9; 32],
        outcome_count: 3,
        liquidity: 100_000_000,
        close_time: svm.get_sysvar::<Clock>().unix_timestamp + 3_600,
    };
    let ix = create_market_ix(&creator.pubkey(), &collateral, &params);
    send(svm, ix, &[creator]).unwrap();
    market_pda(&creator.pubkey(), market_id).0
}

pub fn close_ix(market: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::CloseMarket {}.data(),
        foresight::accounts::CloseMarket { market }.to_account_metas(None),
    )
}

pub fn proposal_pda(market: &Pubkey) -> (Pubkey, u8) {
    pda(&[PROPOSAL_SEED, market.as_ref()])
}

pub fn dispute_pda(market: &Pubkey) -> (Pubkey, u8) {
    pda(&[DISPUTE_SEED, market.as_ref()])
}

pub fn bond_vault_pda(market: &Pubkey) -> (Pubkey, u8) {
    pda(&[BOND_VAULT_SEED, market.as_ref()])
}

impl Env {
    pub fn load(&self) -> Market {
        load_market(&self.svm, &self.market)
    }

    pub fn set_time(&mut self, unix_timestamp: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&clock);
    }

    pub fn send(&mut self, ix: Instruction) -> Result<Vec<String>, Vec<String>> {
        send(&mut self.svm, ix, &[&self.proposer])
    }

    /// Moves to the close time and closes the market.
    pub fn close(&mut self) {
        self.set_time(self.load().close_time);
        self.send(close_ix(self.market)).unwrap();
    }

    pub fn propose_ix(&self, outcome: u8) -> Instruction {
        Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::ProposeOutcome { outcome }.data(),
            foresight::accounts::ProposeOutcome {
                proposer: self.proposer.pubkey(),
                config: config_pda(),
                market: self.market,
                proposal: proposal_pda(&self.market).0,
                collateral_mint: COLLATERAL_MINT,
                bond_vault: bond_vault_pda(&self.market).0,
                proposer_collateral: self.proposer_collateral,
                token_program: token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn dispute_ix(&self) -> Instruction {
        Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::Dispute {}.data(),
            foresight::accounts::DisputeOutcome {
                disputer: self.disputer.pubkey(),
                config: config_pda(),
                market: self.market,
                proposal: proposal_pda(&self.market).0,
                dispute: dispute_pda(&self.market).0,
                collateral_mint: COLLATERAL_MINT,
                bond_vault: bond_vault_pda(&self.market).0,
                disputer_collateral: self.disputer_collateral,
                token_program: token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn settle_ix(&self, ruling: Answer) -> Instruction {
        Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::SettleDispute { ruling }.data(),
            foresight::accounts::SettleDispute {
                admin: self.admin.pubkey(),
                config: config_pda(),
                market: self.market,
                proposal: proposal_pda(&self.market).0,
                dispute: dispute_pda(&self.market).0,
                collateral_mint: COLLATERAL_MINT,
                bond_vault: bond_vault_pda(&self.market).0,
                proposer_collateral: self.proposer_collateral,
                disputer_collateral: self.disputer_collateral,
                treasury_collateral: self.treasury_collateral,
                token_program: token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn finalize_ix(&self) -> Instruction {
        Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::Finalize {}.data(),
            foresight::accounts::Finalize {
                config: config_pda(),
                market: self.market,
                proposal: proposal_pda(&self.market).0,
                collateral_mint: COLLATERAL_MINT,
                bond_vault: bond_vault_pda(&self.market).0,
                proposer_collateral: self.proposer_collateral,
                token_program: token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn send_as_disputer(&mut self, ix: Instruction) -> Result<Vec<String>, Vec<String>> {
        send(&mut self.svm, ix, &[&self.disputer])
    }

    pub fn send_as_admin(&mut self, ix: Instruction) -> Result<Vec<String>, Vec<String>> {
        send(&mut self.svm, ix, &[&self.admin])
    }

    /// Closes the market and proposes `outcome`. Returns the dispute deadline.
    pub fn propose(&mut self, outcome: u8) -> i64 {
        self.close();
        self.send(self.propose_ix(outcome)).unwrap();
        self.load().close_time + DISPUTE_WINDOW
    }

    /// Gets to a disputed proposal of `outcome`.
    pub fn propose_and_dispute(&mut self, outcome: u8) {
        self.propose(outcome);
        self.send_as_disputer(self.dispute_ix()).unwrap();
    }

    /// Balances of the proposer, disputer, treasury and collateral vault.
    pub fn balances(&self) -> [u64; 4] {
        [
            self.proposer_collateral,
            self.disputer_collateral,
            self.treasury_collateral,
            pda(&[VAULT_SEED, self.market.as_ref()]).0,
        ]
        .map(|address| token_balance(&self.svm, &address))
    }

    pub fn bonds(&self) -> u64 {
        token_balance(&self.svm, &bond_vault_pda(&self.market).0)
    }

    /// Asserts the error, and that the market and balances are unchanged.
    #[track_caller]
    pub fn assert_rejected_from(&mut self, send: Send, ix: Instruction, error: &str) {
        let before = (self.load(), self.balances());
        assert_fails_with(send(self, ix), error);
        assert_eq!((self.load(), self.balances()), before);
    }

    #[track_caller]
    pub fn assert_rejected(&mut self, ix: Instruction, error: &str) {
        self.assert_rejected_from(Self::send, ix, error);
    }

    pub fn cancel_ix(&self) -> Instruction {
        Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::CancelMarket {}.data(),
            foresight::accounts::CancelMarket {
                market: self.market,
            }
            .to_account_metas(None),
        )
    }

    pub fn expire_ix(&self) -> Instruction {
        Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::ExpireDispute {}.data(),
            foresight::accounts::ExpireDispute {
                config: config_pda(),
                market: self.market,
                proposal: proposal_pda(&self.market).0,
                dispute: dispute_pda(&self.market).0,
                collateral_mint: COLLATERAL_MINT,
                bond_vault: bond_vault_pda(&self.market).0,
                proposer_collateral: self.proposer_collateral,
                disputer_collateral: self.disputer_collateral,
                token_program: token::ID,
            }
            .to_account_metas(None),
        )
    }
}
