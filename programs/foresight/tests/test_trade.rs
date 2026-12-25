mod common;

use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::instruction::Instruction,
        InstructionData, ToAccountMetas,
    },
    anchor_spl::{token, token_2022},
    common::*,
    foresight::{
        events::Traded,
        math::{
            fee::fee,
            lmsr::{buy_cost, prices, required_deposit, sell_proceeds},
        },
        CreateMarketParams, UpdateConfigParams, MAX_OUTCOMES, VAULT_SEED,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const START_BALANCE: u64 = 10_000_000_000;
const LIQUIDITY: u64 = 100_000_000;
const AMOUNT: u64 = 25_000_000;
/// Set by `common::params`.
const FEE_BPS: u16 = 100;

struct Trader {
    keypair: Keypair,
    collateral: Pubkey,
    /// One token account per outcome.
    outcomes: Vec<Pubkey>,
}

struct Env {
    svm: LiteSVM,
    market: Pubkey,
    vault: Pubkey,
    treasury_collateral: Pubkey,
    trader: Trader,
}

fn env(outcome_count: u8) -> Env {
    let (svm, admin) = setup_initialized();
    env_in(svm, &admin, outcome_count)
}

/// Creates a market and a funded trader. `creator` can be any funded wallet.
fn env_in(mut svm: LiteSVM, creator: &Keypair, outcome_count: u8) -> Env {
    let creator_collateral =
        token_account(&mut svm, COLLATERAL_MINT, creator.pubkey(), START_BALANCE);
    let params = CreateMarketParams {
        market_id: 1,
        question_hash: [9; 32],
        outcome_count,
        liquidity: LIQUIDITY,
        close_time: svm.get_sysvar::<Clock>().unix_timestamp + 3_600,
    };
    let ix = create_market_ix(&creator.pubkey(), &creator_collateral, &params);
    send(&mut svm, ix, &[creator]).unwrap();

    let treasury = load_config(&svm).treasury;
    let treasury_collateral = token_account(&mut svm, COLLATERAL_MINT, treasury, 0);
    let market = market_pda(&creator.pubkey(), params.market_id).0;
    let trader = new_trader(&mut svm, &market, outcome_count);
    Env {
        svm,
        market,
        vault: pda(&[VAULT_SEED, market.as_ref()]).0,
        treasury_collateral,
        trader,
    }
}

fn new_trader(svm: &mut LiteSVM, market: &Pubkey, outcome_count: u8) -> Trader {
    let keypair = funded(svm);
    let owner = keypair.pubkey();
    Trader {
        collateral: token_account(svm, COLLATERAL_MINT, owner, START_BALANCE),
        outcomes: (0..outcome_count)
            .map(|i| {
                let mint = outcome_mint_pda(market, i).0;
                token_account_for(svm, token_2022::ID, mint, owner, 0)
            })
            .collect(),
        keypair,
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Side {
    Buy,
    Sell,
}
use Side::*;

/// Everything a trade can change.
#[derive(Clone, PartialEq, Debug)]
struct Snapshot {
    quantities: Vec<u64>,
    vault: u64,
    treasury: u64,
    trader: u64,
    tokens: Vec<u64>,
}

impl Env {
    fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    /// A trade with no effective price limit.
    fn ix(&self, side: Side, outcome: u8, amount: u64) -> Instruction {
        let limit = if side == Buy { u64::MAX } else { 0 };
        self.ix_with(side, outcome, amount, limit, self.now())
    }

    fn ix_with(
        &self,
        side: Side,
        outcome: u8,
        amount: u64,
        limit: u64,
        deadline: i64,
    ) -> Instruction {
        let data = match side {
            Buy => foresight::instruction::Buy {
                outcome,
                amount,
                max_cost: limit,
                deadline,
            }
            .data(),
            Sell => foresight::instruction::Sell {
                outcome,
                amount,
                min_proceeds: limit,
                deadline,
            }
            .data(),
        };
        // For an outcome that doesn't exist, pass outcome 0's genuine accounts.
        let exists = usize::from(outcome) < self.trader.outcomes.len();
        let existing = if exists { outcome } else { 0 };
        let accounts = foresight::accounts::Trade {
            trader: self.trader.keypair.pubkey(),
            config: config_pda(),
            market: self.market,
            collateral_mint: COLLATERAL_MINT,
            vault: self.vault,
            outcome_mint: outcome_mint_pda(&self.market, existing).0,
            trader_collateral: self.trader.collateral,
            trader_outcome: self.trader.outcomes[usize::from(existing)],
            treasury_collateral: self.treasury_collateral,
            token_program: token::ID,
            outcome_token_program: token_2022::ID,
        }
        .to_account_metas(None);
        Instruction::new_with_bytes(foresight::id(), &data, accounts)
    }

    fn send(&mut self, ix: Instruction) -> Result<Vec<String>, Vec<String>> {
        send(&mut self.svm, ix, &[&self.trader.keypair])
    }

    fn snapshot(&self) -> Snapshot {
        let balance = |address| token_balance(&self.svm, address);
        Snapshot {
            quantities: load_market(&self.svm, &self.market)
                .active_quantities()
                .to_vec(),
            vault: balance(&self.vault),
            treasury: balance(&self.treasury_collateral),
            trader: balance(&self.trader.collateral),
            tokens: self.trader.outcomes.iter().map(balance).collect(),
        }
    }

    /// Asserts the error, and that nothing changed.
    #[track_caller]
    fn assert_rejected(&mut self, ix: Instruction, error: &str) {
        let before = self.snapshot();
        assert_fails_with(self.send(ix), error);
        assert_eq!(self.snapshot(), before);
    }
}

/// Replaces one account of an instruction.
fn swap(mut ix: Instruction, from: Pubkey, to: Pubkey) -> Instruction {
    let meta = ix.accounts.iter_mut().find(|meta| meta.pubkey == from);
    meta.unwrap().pubkey = to;
    ix
}

#[test]
fn buy_moves_cost_fee_and_tokens() {
    let mut env = env(3);
    let before = env.snapshot();
    let cost = buy_cost(&before.quantities, LIQUIDITY, 1, AMOUNT).unwrap();
    let fee = fee(cost, FEE_BPS).unwrap();
    assert!(fee > 0);

    let logs = env.send(env.ix(Buy, 1, AMOUNT)).unwrap();

    let after = env.snapshot();
    assert_eq!(
        after,
        Snapshot {
            quantities: vec![0, AMOUNT, 0],
            vault: before.vault + cost,
            treasury: fee,
            trader: START_BALANCE - cost - fee,
            tokens: vec![0, AMOUNT, 0],
        }
    );
    let event: Traded = decode_event(&logs);
    assert_eq!(event.market, env.market);
    assert_eq!(event.trader, env.trader.keypair.pubkey());
    assert_eq!((event.outcome, event.is_buy), (1, true));
    assert_eq!(
        (event.amount, event.collateral, event.fee),
        (AMOUNT, cost, fee)
    );
    assert_eq!(event.prices, prices(&after.quantities, LIQUIDITY).unwrap());
    assert_eq!(event.timestamp, env.now());
}

#[test]
fn sell_moves_proceeds_fee_and_tokens() {
    let mut env = env(3);
    env.send(env.ix(Buy, 1, AMOUNT)).unwrap();
    let before = env.snapshot();
    let sold = AMOUNT / 3;
    let proceeds = sell_proceeds(&before.quantities, LIQUIDITY, 1, sold).unwrap();
    let fee = fee(proceeds, FEE_BPS).unwrap();
    assert!(fee > 0);

    let logs = env.send(env.ix(Sell, 1, sold)).unwrap();

    let after = env.snapshot();
    assert_eq!(
        after,
        Snapshot {
            quantities: vec![0, AMOUNT - sold, 0],
            vault: before.vault - proceeds,
            treasury: before.treasury + fee,
            trader: before.trader + proceeds - fee,
            tokens: vec![0, AMOUNT - sold, 0],
        }
    );
    let event: Traded = decode_event(&logs);
    assert_eq!((event.outcome, event.is_buy), (1, false));
    assert_eq!(
        (event.amount, event.collateral, event.fee),
        (sold, proceeds, fee)
    );
    assert_eq!(event.prices, prices(&after.quantities, LIQUIDITY).unwrap());
}

#[test]
fn price_limits_include_the_fee_and_are_exact() {
    let mut env = env(2);
    let q = env.snapshot().quantities;
    let cost = buy_cost(&q, LIQUIDITY, 0, AMOUNT).unwrap();
    let total = cost + fee(cost, FEE_BPS).unwrap();
    let now = env.now();
    env.assert_rejected(
        env.ix_with(Buy, 0, AMOUNT, total - 1, now),
        "SlippageExceeded",
    );
    env.send(env.ix_with(Buy, 0, AMOUNT, total, now)).unwrap();

    let q = env.snapshot().quantities;
    let proceeds = sell_proceeds(&q, LIQUIDITY, 0, AMOUNT).unwrap();
    let net = proceeds - fee(proceeds, FEE_BPS).unwrap();
    env.assert_rejected(
        env.ix_with(Sell, 0, AMOUNT, net + 1, now),
        "SlippageExceeded",
    );
    env.send(env.ix_with(Sell, 0, AMOUNT, net, now)).unwrap();
}

#[test]
fn rejects_expired_empty_and_unknown_outcome_trades() {
    let mut env = env(2);
    env.send(env.ix(Buy, 0, AMOUNT)).unwrap();
    let expired = env.now() - 1;
    for (side, limit) in [(Buy, u64::MAX), (Sell, 0)] {
        env.assert_rejected(env.ix_with(side, 0, 1, limit, expired), "DeadlinePassed");
        env.assert_rejected(env.ix(side, 0, 0), "ZeroAmount");
        // Past this market's outcomes, and past the end of the arrays.
        for outcome in [2, MAX_OUTCOMES, u8::MAX] {
            env.assert_rejected(env.ix(side, outcome, 1), "InvalidOutcome");
        }
    }
}

#[test]
fn trading_stops_at_close_time() {
    let mut env = env(2);
    let mut clock = env.svm.get_sysvar::<Clock>();
    clock.unix_timestamp = load_market(&env.svm, &env.market).close_time - 1;
    env.svm.set_sysvar(&clock);
    env.send(env.ix(Buy, 0, AMOUNT)).unwrap();

    clock.unix_timestamp += 1;
    env.svm.set_sysvar(&clock);
    env.assert_rejected(env.ix(Buy, 0, 1), "MarketNotOpen");
    env.assert_rejected(env.ix(Sell, 0, 1), "MarketNotOpen");
}

#[test]
fn cannot_sell_tokens_you_do_not_hold() {
    let mut env = env(2);
    // Someone else holds plenty, so the market itself could cover the sale.
    env.send(env.ix(Buy, 0, 2 * AMOUNT)).unwrap();
    let holder = std::mem::replace(&mut env.trader, new_trader(&mut env.svm, &env.market, 2));
    env.send(env.ix(Buy, 0, AMOUNT)).unwrap();
    env.assert_rejected(env.ix(Sell, 0, AMOUNT + 1), "insufficient funds");

    // Nor sell the holder's tokens, nor pay with their collateral.
    let theirs = swap(
        env.ix(Sell, 0, 1),
        env.trader.outcomes[0],
        holder.outcomes[0],
    );
    env.assert_rejected(theirs, "ConstraintTokenOwner");
    let theirs = swap(env.ix(Buy, 0, 1), env.trader.collateral, holder.collateral);
    env.assert_rejected(theirs, "ConstraintTokenOwner");
}

#[test]
fn cannot_buy_what_you_cannot_afford() {
    let mut env = env(2);
    env.assert_rejected(env.ix(Buy, 0, 2 * START_BALANCE), "insufficient funds");
}

#[test]
fn rejects_substituted_accounts() {
    let mut env = env(2);
    env.send(env.ix(Buy, 0, AMOUNT)).unwrap();
    // A second market, whose vault and mints are genuine but not this market's.
    let creator = funded(&mut env.svm);
    let other = env_in(std::mem::take(&mut env.svm), &creator, 2);
    env.svm = other.svm;
    let trader = env.trader.keypair.pubkey();
    let traders_other_account = token_account(&mut env.svm, COLLATERAL_MINT, trader, 0);

    for side in [Buy, Sell] {
        let ix = env.ix(side, 0, 1);
        // Keep the fee.
        env.assert_rejected(
            swap(ix.clone(), env.treasury_collateral, traders_other_account),
            "ConstraintTokenOwner",
        );
        env.assert_rejected(
            swap(ix.clone(), env.treasury_collateral, env.trader.collateral),
            "ConstraintDuplicateMutableAccount",
        );
        env.assert_rejected(swap(ix.clone(), env.vault, other.vault), "ConstraintSeeds");
        // Trade one outcome at another's price.
        env.assert_rejected(
            swap(
                swap(
                    ix.clone(),
                    outcome_mint_pda(&env.market, 0).0,
                    outcome_mint_pda(&env.market, 1).0,
                ),
                env.trader.outcomes[0],
                env.trader.outcomes[1],
            ),
            "ConstraintSeeds",
        );
        // Drain this vault at the other market's prices.
        env.assert_rejected(swap(ix, env.market, other.market), "ConstraintSeeds");
    }
}

#[test]
fn markets_can_be_free_of_fees() {
    let (mut svm, admin) = setup_initialized();
    let no_fee = UpdateConfigParams {
        fee_bps: Some(0),
        ..Default::default()
    };
    send(
        &mut svm,
        update_ix(&admin.pubkey(), None, no_fee),
        &[&admin],
    )
    .unwrap();
    let mut env = env_in(svm, &admin, 2);
    env.send(env.ix(Buy, 0, AMOUNT)).unwrap();
    env.send(env.ix(Sell, 0, AMOUNT)).unwrap();
    assert_eq!(env.snapshot().treasury, 0);
}

/// The solvency property from `lmsr.rs`, through the real token accounts.
#[test]
fn vault_stays_solvent_over_many_trades() {
    for n in [2, MAX_OUTCOMES] {
        let mut env = env(n);
        let deposit = required_deposit(LIQUIDITY, n).unwrap();
        // A fixed pseudo-random sequence (xorshift), so failures repeat.
        let mut state = 0x9e37_79b9_7f4a_7c15u64;
        let mut random = |below: u64| {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            state % below
        };
        let mut max_units = 0;
        for _ in 0..60 {
            let outcome = random(u64::from(n)) as u8;
            let held = env.snapshot().tokens[usize::from(outcome)];
            let (side, amount) = if held > 0 && random(2) == 0 {
                (Sell, 1 + random(held))
            } else {
                (Buy, 1 + random(2 * LIQUIDITY))
            };
            let logs = env.send(env.ix(side, outcome, amount)).unwrap();
            max_units = max_units.max(units_used(&logs));

            let after = env.snapshot();
            assert!(after.vault >= *after.quantities.iter().max().unwrap());
            assert_eq!(after.quantities, after.tokens);
        }
        println!("{n} outcomes: at most {max_units} compute units per trade");

        for outcome in 0..n {
            let held = env.snapshot().tokens[usize::from(outcome)];
            if held > 0 {
                env.send(env.ix(Sell, outcome, held)).unwrap();
            }
        }
        let end = env.snapshot();
        assert!(end.vault >= deposit);
        // No collateral appeared or vanished.
        assert_eq!(
            end.vault + end.treasury + end.trader,
            deposit + START_BALANCE
        );
    }
}
