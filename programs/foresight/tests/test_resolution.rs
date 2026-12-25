mod common;

use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::token,
    common::*,
    foresight::{
        events::{MarketClosed, OutcomeProposed},
        CreateMarketParams, Market, MarketStatus, Proposal, UpdateConfigParams, BOND_VAULT_SEED,
        PROPOSAL_SEED, VAULT_SEED,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const START_BALANCE: u64 = 1_000_000_000;
/// Set by `common::params`.
const BOND: u64 = 50_000_000;
const DISPUTE_WINDOW: i64 = 3_600;

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    market: Pubkey,
    /// Has no role in the market.
    proposer: Keypair,
    proposer_collateral: Pubkey,
}

/// An open three-outcome market and a funded proposer.
fn env() -> Env {
    let (mut svm, admin) = setup_initialized();
    let market = new_market(&mut svm, &admin, 1);
    let proposer = funded(&mut svm);
    let proposer_collateral =
        token_account(&mut svm, COLLATERAL_MINT, proposer.pubkey(), START_BALANCE);
    Env {
        svm,
        admin,
        market,
        proposer,
        proposer_collateral,
    }
}

fn new_market(svm: &mut LiteSVM, creator: &Keypair, market_id: u64) -> Pubkey {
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

fn close_ix(market: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::CloseMarket {}.data(),
        foresight::accounts::CloseMarket { market }.to_account_metas(None),
    )
}

fn proposal_pda(market: &Pubkey) -> (Pubkey, u8) {
    pda(&[PROPOSAL_SEED, market.as_ref()])
}

fn bond_vault_pda(market: &Pubkey) -> (Pubkey, u8) {
    pda(&[BOND_VAULT_SEED, market.as_ref()])
}

impl Env {
    fn load(&self) -> Market {
        load_market(&self.svm, &self.market)
    }

    fn set_time(&mut self, unix_timestamp: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&clock);
    }

    fn send(&mut self, ix: Instruction) -> Result<Vec<String>, Vec<String>> {
        send(&mut self.svm, ix, &[&self.proposer])
    }

    /// Moves to the close time and closes the market.
    fn close(&mut self) {
        self.set_time(self.load().close_time);
        self.send(close_ix(self.market)).unwrap();
    }

    fn propose_ix(&self, outcome: u8) -> Instruction {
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

    /// Asserts the error, and that the market and the proposer's funds are
    /// unchanged.
    #[track_caller]
    fn assert_rejected(&mut self, ix: Instruction, error: &str) {
        let before = (
            self.load(),
            token_balance(&self.svm, &self.proposer_collateral),
        );
        assert_fails_with(self.send(ix), error);
        let after = (
            self.load(),
            token_balance(&self.svm, &self.proposer_collateral),
        );
        assert_eq!(after, before);
    }
}

#[test]
fn anyone_closes_a_market_at_its_close_time() {
    let mut env = env();
    let before = env.load();
    env.set_time(before.close_time - 1);
    env.assert_rejected(close_ix(env.market), "CloseTimeNotReached");

    env.set_time(before.close_time);
    let logs = env.send(close_ix(env.market)).unwrap();
    let event: MarketClosed = decode_event(&logs);
    assert_eq!(event.market, env.market);
    assert_eq!(event.timestamp, before.close_time);
    let expected = Market {
        status: MarketStatus::Closed,
        ..before
    };
    assert_eq!(env.load(), expected);

    env.assert_rejected(close_ix(env.market), "MarketNotOpen");
}

#[test]
fn proposing_records_the_answer_and_escrows_the_bond() {
    let mut env = env();
    env.close();
    let before = env.load();
    let vault = pda(&[VAULT_SEED, env.market.as_ref()]).0;
    let vault_before = token_balance(&env.svm, &vault);
    // Later than the close time, to tell the two apart.
    let now = before.close_time + 500;
    env.set_time(now);

    let logs = env.send(env.propose_ix(2)).unwrap();

    let (address, bump) = proposal_pda(&env.market);
    let (bond_vault, bond_vault_bump) = bond_vault_pda(&env.market);
    let account = env.svm.get_account(&address).unwrap();
    assert_eq!(
        Proposal::try_deserialize(&mut account.data.as_slice()).unwrap(),
        Proposal {
            market: env.market,
            proposer: env.proposer.pubkey(),
            outcome: 2,
            bond: BOND,
            proposed_at: now,
            dispute_deadline: now + DISPUTE_WINDOW,
            bump,
            bond_vault_bump,
        }
    );
    let expected = Market {
        status: MarketStatus::Proposed,
        ..before
    };
    assert_eq!(env.load(), expected);
    assert_eq!(token_balance(&env.svm, &bond_vault), BOND);
    assert_eq!(
        token_balance(&env.svm, &env.proposer_collateral),
        START_BALANCE - BOND
    );
    assert_eq!(token_balance(&env.svm, &vault), vault_before);

    let event: OutcomeProposed = decode_event(&logs);
    assert_eq!(event.market, env.market);
    assert_eq!(event.proposer, env.proposer.pubkey());
    assert_eq!(event.outcome, 2);
    assert_eq!(event.bond, BOND);
    assert_eq!(event.proposed_at, now);
    assert_eq!(event.dispute_deadline, now + DISPUTE_WINDOW);
}

#[test]
fn cannot_propose_before_the_market_is_closed() {
    let mut env = env();
    env.assert_rejected(env.propose_ix(0), "MarketNotClosed");
    // Past the close time, but nobody has closed it.
    env.set_time(env.load().close_time);
    env.assert_rejected(env.propose_ix(0), "MarketNotClosed");
}

#[test]
fn a_market_takes_one_proposal() {
    let mut env = env();
    env.close();
    env.send(env.propose_ix(0)).unwrap();
    env.assert_rejected(env.propose_ix(1), "already in use");
    env.assert_rejected(close_ix(env.market), "MarketNotOpen");
}

#[test]
fn rejects_unknown_outcomes() {
    let mut env = env();
    env.close();
    for outcome in [3, u8::MAX] {
        env.assert_rejected(env.propose_ix(outcome), "InvalidOutcome");
    }
}

#[test]
fn proposer_must_afford_the_bond() {
    let mut env = env();
    env.close();
    let owner = env.proposer.pubkey();
    env.proposer_collateral = token_account(&mut env.svm, COLLATERAL_MINT, owner, BOND - 1);
    env.assert_rejected(env.propose_ix(0), "insufficient funds");
    // Exactly the bond is enough.
    env.proposer_collateral = token_account(&mut env.svm, COLLATERAL_MINT, owner, BOND);
    env.send(env.propose_ix(0)).unwrap();
}

#[test]
fn config_changes_do_not_affect_the_bond_or_window() {
    let mut env = env();
    let change = UpdateConfigParams {
        default_bond: Some(2 * BOND),
        default_dispute_window: Some(2 * DISPUTE_WINDOW),
        ..Default::default()
    };
    let ix = update_ix(&env.admin.pubkey(), None, change);
    send(&mut env.svm, ix, &[&env.admin]).unwrap();

    env.close();
    let logs = env.send(env.propose_ix(0)).unwrap();
    let event: OutcomeProposed = decode_event(&logs);
    assert_eq!(event.bond, BOND);
    assert_eq!(event.dispute_deadline - event.proposed_at, DISPUTE_WINDOW);
}

#[test]
fn rejects_substituted_accounts() {
    let mut env = env();
    let other = new_market(&mut env.svm, &env.admin, 2);
    env.close();
    let ix = env.propose_ix(0);

    // Another market's proposal or bond vault.
    for (from, to) in [
        (proposal_pda(&env.market).0, proposal_pda(&other).0),
        (bond_vault_pda(&env.market).0, bond_vault_pda(&other).0),
    ] {
        env.assert_rejected(swap(ix.clone(), from, to), "ConstraintSeeds");
    }

    // Someone else's collateral.
    let stranger = Pubkey::new_unique();
    let theirs = token_account(&mut env.svm, COLLATERAL_MINT, stranger, START_BALANCE);
    env.assert_rejected(
        swap(ix.clone(), env.proposer_collateral, theirs),
        "ConstraintTokenOwner",
    );

    // A bond in a worthless token.
    let fake_mint = Pubkey::new_unique();
    set_mint(&mut env.svm, fake_mint, token::ID, 6);
    let fake = token_account(
        &mut env.svm,
        fake_mint,
        env.proposer.pubkey(),
        START_BALANCE,
    );
    env.assert_rejected(
        swap(
            swap(ix, COLLATERAL_MINT, fake_mint),
            env.proposer_collateral,
            fake,
        ),
        "InvalidCollateralMint",
    );
}
