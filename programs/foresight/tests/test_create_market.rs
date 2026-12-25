mod common;

use {
    anchor_lang::{
        prelude::{AccountMeta, Clock, Pubkey},
        solana_program::{instruction::Instruction, program_pack::Pack},
    },
    anchor_spl::{
        token::{self, spl_token},
        token_2022::{self, spl_token_2022},
    },
    common::*,
    foresight::{
        events::MarketCreated, math::lmsr::required_deposit, CreateMarketParams, Market,
        MarketStatus, UpdateConfigParams, COLLATERAL_DECIMALS, MAX_OUTCOMES, MIN_LIQUIDITY,
        VAULT_SEED,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const START_BALANCE: u64 = 1_000_000_000;

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    creator: Keypair,
    creator_collateral: Pubkey,
}

fn env() -> Env {
    let (mut svm, admin) = setup_initialized();
    let creator = funded(&mut svm);
    let creator_collateral =
        token_account(&mut svm, COLLATERAL_MINT, creator.pubkey(), START_BALANCE);
    Env {
        svm,
        admin,
        creator,
        creator_collateral,
    }
}

impl Env {
    fn params(&self, outcome_count: u8) -> CreateMarketParams {
        CreateMarketParams {
            market_id: 42,
            question_hash: [9; 32],
            outcome_count,
            liquidity: 100_000_000,
            close_time: self.svm.get_sysvar::<Clock>().unix_timestamp + 3_600,
        }
    }

    fn ix(&self, params: &CreateMarketParams) -> Instruction {
        create_market_ix(&self.creator.pubkey(), &self.creator_collateral, params)
    }

    fn send(&mut self, ix: Instruction) -> Result<Vec<String>, Vec<String>> {
        send(&mut self.svm, ix, &[&self.creator])
    }

    fn market(&self, market_id: u64) -> Market {
        load_market(&self.svm, &market_pda(&self.creator.pubkey(), market_id).0)
    }

    /// Asserts the error, and that no market or deposit was left behind.
    #[track_caller]
    fn assert_rejected(&mut self, ix: Instruction, error: &str) {
        assert_fails_with(self.send(ix), error);
        let market = market_pda(&self.creator.pubkey(), 42).0;
        assert!(self.svm.get_account(&market).is_none());
        assert_eq!(
            token_balance(&self.svm, &self.creator_collateral),
            START_BALANCE
        );
    }
}

/// A new Token-2022 mint that only the market can mint from.
#[track_caller]
fn assert_outcome_mint(svm: &LiteSVM, market: &Pubkey, index: u8) {
    let account = svm.get_account(&outcome_mint_pda(market, index).0).unwrap();
    assert_eq!(account.owner, token_2022::ID);
    let mint = spl_token_2022::state::Mint::unpack(&account.data).unwrap();
    assert_eq!(mint.mint_authority, Some(*market).into());
    assert_eq!(mint.freeze_authority, None.into());
    assert_eq!(mint.decimals, COLLATERAL_DECIMALS);
    assert_eq!(mint.supply, 0);
}

#[test]
fn creates_markets_of_every_size() {
    for n in 2..=MAX_OUTCOMES {
        let mut env = env();
        let params = env.params(n);
        let creator = env.creator.pubkey();
        let (market, bump) = market_pda(&creator, params.market_id);
        let (vault, vault_bump) = pda(&[VAULT_SEED, market.as_ref()]);

        let logs = env.send(env.ix(&params)).unwrap();
        let usage = logs
            .iter()
            .rfind(|line| line.contains("consumed") && line.contains(&foresight::id().to_string()));
        println!("{n} outcomes: {}", usage.unwrap());

        let mut outcome_mint_bumps = [0; MAX_OUTCOMES as usize];
        for i in 0..n {
            let mint_bump = outcome_mint_pda(&market, i).1;
            outcome_mint_bumps[usize::from(i)] = mint_bump;
            assert_outcome_mint(&env.svm, &market, i);
        }

        // Terms come from `common::params`, the config the market was made under.
        assert_eq!(
            env.market(params.market_id),
            Market {
                creator,
                market_id: params.market_id,
                question_hash: params.question_hash,
                status: MarketStatus::Open,
                close_time: params.close_time,
                liquidity: params.liquidity,
                quantities: [0; MAX_OUTCOMES as usize],
                outcome_count: n,
                fee_bps: 100,
                bond: 50_000_000,
                dispute_window: 3_600,
                bump,
                vault_bump,
                outcome_mint_bumps,
                answer: None,
            }
        );

        let deposit = required_deposit(params.liquidity, n).unwrap();
        let event: MarketCreated = decode_event(&logs);
        assert_eq!((event.market, event.creator), (market, creator));
        assert_eq!(event.market_id, params.market_id);
        assert_eq!(event.question_hash, params.question_hash);
        assert_eq!(event.outcome_count, n);
        assert_eq!(
            (event.liquidity, event.deposit),
            (params.liquidity, deposit)
        );
        assert_eq!(event.close_time, params.close_time);

        let account = env.svm.get_account(&vault).unwrap();
        let state = spl_token::state::Account::unpack(&account.data).unwrap();
        assert_eq!(
            (state.amount, state.owner, state.mint),
            (deposit, market, COLLATERAL_MINT)
        );
        assert_eq!(
            token_balance(&env.svm, &env.creator_collateral),
            START_BALANCE - deposit
        );
    }
}

#[test]
fn rejects_bad_terms() {
    let mut env = env();
    for n in [0, 1, MAX_OUTCOMES + 1] {
        let ix = env.ix(&env.params(n));
        env.assert_rejected(ix, "OutcomeCountOutOfRange");
    }

    let mut params = env.params(2);
    params.liquidity = MIN_LIQUIDITY - 1;
    env.assert_rejected(env.ix(&params), "LiquidityOutOfRange");

    let mut params = env.params(2);
    params.close_time -= 3_600;
    env.assert_rejected(env.ix(&params), "CloseTimeOutOfRange");
}

#[test]
fn rejects_wrong_outcome_mints() {
    let mut env = env();
    let params = env.params(3);

    let mut missing = env.ix(&params);
    missing.accounts.pop();
    env.assert_rejected(missing, "InvalidOutcomeMints");

    let mut extra = env.ix(&params);
    extra
        .accounts
        .push(AccountMeta::new(Pubkey::new_unique(), false));
    env.assert_rejected(extra, "InvalidOutcomeMints");

    let mut swapped = env.ix(&params);
    let last = swapped.accounts.len() - 1;
    swapped.accounts.swap(last, last - 1);
    env.assert_rejected(swapped, "InvalidOutcomeMints");
}

#[test]
fn creator_must_afford_the_deposit() {
    let mut env = env();
    let mut params = env.params(2);
    // Needs about 1,386 tokens; the creator has 1,000.
    params.liquidity = 2_000_000_000;
    env.assert_rejected(env.ix(&params), "insufficient funds");
}

#[test]
fn rejects_other_collateral() {
    let mut env = env();
    let fake_mint = Pubkey::new_unique();
    set_mint(&mut env.svm, fake_mint, token::ID, COLLATERAL_DECIMALS);
    let creator = env.creator.pubkey();
    let fake_tokens = token_account(&mut env.svm, fake_mint, creator, START_BALANCE);

    let mut ix = env.ix(&env.params(2));
    for meta in &mut ix.accounts {
        if meta.pubkey == COLLATERAL_MINT {
            meta.pubkey = fake_mint;
        } else if meta.pubkey == env.creator_collateral {
            meta.pubkey = fake_tokens;
        }
    }
    env.assert_rejected(ix, "InvalidCollateralMint");
}

#[test]
fn cannot_spend_another_wallets_collateral() {
    let mut env = env();
    let victim = Pubkey::new_unique();
    let victims_tokens = token_account(&mut env.svm, COLLATERAL_MINT, victim, START_BALANCE);
    let mut ix = env.ix(&env.params(2));
    for meta in &mut ix.accounts {
        if meta.pubkey == env.creator_collateral {
            meta.pubkey = victims_tokens;
        }
    }
    env.assert_rejected(ix, "ConstraintTokenOwner");
}

/// Anyone can send lamports to an address that doesn't exist yet.
#[test]
fn prefunded_addresses_do_not_block_creation() {
    let mut env = env();
    let params = env.params(3);
    let market = market_pda(&env.creator.pubkey(), params.market_id).0;
    let vault = pda(&[VAULT_SEED, market.as_ref()]).0;
    // Less than rent, and more than rent.
    for (address, lamports) in [
        (market, 1_000_000),
        (vault, 1_000_000),
        (outcome_mint_pda(&market, 0).0, 1_000_000),
        (outcome_mint_pda(&market, 1).0, 50_000_000),
    ] {
        env.svm.airdrop(&address, lamports).unwrap();
    }
    env.send(env.ix(&params)).unwrap();

    assert_eq!(env.market(params.market_id).outcome_count, 3);
    assert_eq!(
        token_balance(&env.svm, &vault),
        required_deposit(params.liquidity, 3).unwrap()
    );
    for i in 0..3 {
        assert_outcome_mint(&env.svm, &market, i);
    }
}

#[test]
fn market_ids_are_unique_per_creator() {
    let mut env = env();
    let mut params = env.params(2);
    env.send(env.ix(&params)).unwrap();
    assert_fails_with(env.send(env.ix(&params)), "already in use");
    params.market_id += 1;
    env.send(env.ix(&params)).unwrap();
}

#[test]
fn config_changes_do_not_affect_existing_markets() {
    let mut env = env();
    let params = env.params(2);
    env.send(env.ix(&params)).unwrap();
    let before = env.market(params.market_id);

    let update = update_ix(
        &env.admin.pubkey(),
        None,
        UpdateConfigParams {
            fee_bps: Some(500),
            default_bond: Some(1_000_000),
            default_dispute_window: Some(60),
            ..Default::default()
        },
    );
    send(&mut env.svm, update, &[&env.admin]).unwrap();
    let config = load_config(&env.svm);
    assert_eq!(
        (
            config.fee_bps,
            config.default_bond,
            config.default_dispute_window
        ),
        (500, 1_000_000, 60)
    );
    assert_eq!(env.market(params.market_id), before);
}
