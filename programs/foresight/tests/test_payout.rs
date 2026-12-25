mod common;

use {
    anchor_lang::{
        prelude::Pubkey, solana_program::instruction::Instruction, InstructionData, ToAccountMetas,
    },
    anchor_spl::{token, token_2022},
    common::{resolution::*, *},
    foresight::{
        events::{LiquidityWithdrawn, Redeemed},
        Answer, VAULT_SEED,
    },
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const OUTCOMES: u8 = 3;

struct Holder {
    keypair: Keypair,
    collateral: Pubkey,
    /// One token account per outcome.
    outcomes: Vec<Pubkey>,
}

fn vault(env: &Env) -> Pubkey {
    pda(&[VAULT_SEED, env.market.as_ref()]).0
}

fn vault_balance(env: &Env) -> u64 {
    token_balance(&env.svm, &vault(env))
}

/// A new wallet that buys the given amount of each outcome.
fn holder(env: &mut Env, amounts: [u64; OUTCOMES as usize]) -> Holder {
    let keypair = funded(&mut env.svm);
    let owner = keypair.pubkey();
    let holder = Holder {
        collateral: token_account(&mut env.svm, COLLATERAL_MINT, owner, START_BALANCE),
        outcomes: (0..OUTCOMES)
            .map(|i| {
                let mint = outcome_mint_pda(&env.market, i).0;
                token_account_for(&mut env.svm, token_2022::ID, mint, owner, 0)
            })
            .collect(),
        keypair,
    };
    for (outcome, amount) in (0..OUTCOMES).zip(amounts).filter(|(_, amount)| *amount > 0) {
        let ix = Instruction::new_with_bytes(
            foresight::id(),
            &foresight::instruction::Buy {
                outcome,
                amount,
                max_cost: u64::MAX,
                deadline: i64::MAX,
            }
            .data(),
            foresight::accounts::Trade {
                trader: owner,
                config: config_pda(),
                market: env.market,
                collateral_mint: COLLATERAL_MINT,
                vault: vault(env),
                outcome_mint: outcome_mint_pda(&env.market, outcome).0,
                trader_collateral: holder.collateral,
                trader_outcome: holder.outcomes[usize::from(outcome)],
                treasury_collateral: env.treasury_collateral,
                token_program: token::ID,
                outcome_token_program: token_2022::ID,
            }
            .to_account_metas(None),
        );
        send(&mut env.svm, ix, &[&holder.keypair]).unwrap();
    }
    holder
}

fn redeem_ix(env: &Env, holder: &Holder, outcome: u8, amount: u64) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::Redeem { outcome, amount }.data(),
        foresight::accounts::Redeem {
            holder: holder.keypair.pubkey(),
            config: config_pda(),
            market: env.market,
            collateral_mint: COLLATERAL_MINT,
            vault: vault(env),
            outcome_mint: outcome_mint_pda(&env.market, outcome).0,
            holder_outcome: holder.outcomes[usize::from(outcome)],
            holder_collateral: holder.collateral,
            token_program: token::ID,
            outcome_token_program: token_2022::ID,
        }
        .to_account_metas(None),
    )
}

/// Redeems and returns the collateral received.
#[track_caller]
fn redeem(env: &mut Env, holder: &Holder, outcome: u8, amount: u64) -> u64 {
    let before = token_balance(&env.svm, &holder.collateral);
    let vault_before = vault_balance(env);
    let ix = redeem_ix(env, holder, outcome, amount);
    let logs = send(&mut env.svm, ix, &[&holder.keypair]).unwrap();
    let payout = token_balance(&env.svm, &holder.collateral) - before;
    assert_eq!(vault_balance(env), vault_before - payout);

    let event: Redeemed = decode_event(&logs);
    assert_eq!(event.market, env.market);
    assert_eq!(event.holder, holder.keypair.pubkey());
    assert_eq!(
        (event.outcome, event.amount, event.payout),
        (outcome, amount, payout)
    );
    payout
}

/// Asserts the error, and that the vault and market are unchanged.
#[track_caller]
fn assert_rejected(env: &mut Env, signer: &Keypair, ix: Instruction, error: &str) {
    let before = (env.load(), vault_balance(env));
    assert_fails_with(send(&mut env.svm, ix, &[signer]), error);
    assert_eq!((env.load(), vault_balance(env)), before);
}

/// The market's creator is the env's admin.
fn withdraw_ix(env: &Env, creator_collateral: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::WithdrawLiquidity {}.data(),
        foresight::accounts::WithdrawLiquidity {
            creator: env.admin.pubkey(),
            config: config_pda(),
            market: env.market,
            collateral_mint: COLLATERAL_MINT,
            vault: vault(env),
            creator_collateral,
            token_program: token::ID,
        }
        .to_account_metas(None),
    )
}

fn resolve(env: &mut Env, outcome: u8) {
    let deadline = env.propose(outcome);
    env.set_time(deadline);
    env.send(env.finalize_ix()).unwrap();
}

fn cancel(env: &mut Env) {
    env.propose_and_dispute(0);
    env.send_as_admin(env.settle_ix(Answer::Invalid)).unwrap();
    env.send(env.cancel_ix()).unwrap();
}

#[test]
fn winning_tokens_redeem_one_to_one() {
    let mut env = env();
    let winner = holder(&mut env, [10_000_000, 40_000_000, 0]);
    let loser = holder(&mut env, [70_000_000, 0, 0]);
    resolve(&mut env, 1);

    // In parts, down to a single base unit.
    assert_eq!(redeem(&mut env, &winner, 1, 1), 1);
    assert_eq!(redeem(&mut env, &winner, 1, 39_999_999), 39_999_999);
    assert_eq!(token_balance(&env.svm, &winner.outcomes[1]), 0);
    assert_eq!(env.load().quantities[1], 0);

    // Everything is burned, so there is nothing to redeem twice.
    let ix = redeem_ix(&env, &winner, 1, 1);
    assert_rejected(&mut env, &winner.keypair, ix, "InsufficientQuantity");
    for holder in [&winner, &loser] {
        let ix = redeem_ix(&env, holder, 0, 1);
        assert_rejected(&mut env, &holder.keypair, ix, "LosingOutcome");
    }
}

#[test]
fn cancelled_markets_pay_every_outcome_an_equal_share() {
    let mut env = env();
    let one = holder(&mut env, [30_000_000, 0, 10_000_001]);
    let two = holder(&mut env, [0, 5, 60_000_000]);
    cancel(&mut env);

    assert_eq!(redeem(&mut env, &one, 0, 30_000_000), 10_000_000);
    // 10,000,001 / 3, rounded down.
    assert_eq!(redeem(&mut env, &one, 2, 10_000_001), 3_333_333);
    assert_eq!(redeem(&mut env, &two, 2, 60_000_000), 20_000_000);

    // Tokens are never burned for nothing.
    let ix = redeem_ix(&env, &two, 1, 2);
    assert_rejected(&mut env, &two.keypair, ix, "PayoutTooSmall");
    assert_eq!(redeem(&mut env, &two, 1, 5), 1);
}

#[test]
fn nothing_pays_before_the_market_is_final() {
    let mut env = env();
    let holder = holder(&mut env, [10_000_000, 0, 0]);
    let collateral = token_account(&mut env.svm, COLLATERAL_MINT, env.admin.pubkey(), 0);
    let admin = env.admin.insecure_clone();

    let check = |env: &mut Env| {
        let ix = redeem_ix(env, &holder, 0, 1_000);
        assert_rejected(env, &holder.keypair, ix, "MarketNotPayable");
        let ix = withdraw_ix(env, collateral);
        assert_rejected(env, &admin, ix, "MarketNotPayable");
    };
    check(&mut env); // Open
    env.close();
    check(&mut env);
    env.send(env.propose_ix(0)).unwrap();
    check(&mut env);
    env.send_as_disputer(env.dispute_ix()).unwrap();
    check(&mut env);
    env.send_as_admin(env.settle_ix(Answer::Outcome(0)))
        .unwrap();
    check(&mut env); // Settled, but not finalized.
    env.send(env.finalize_ix()).unwrap();
    assert_eq!(redeem(&mut env, &holder, 0, 1_000), 1_000);
}

#[test]
fn creator_withdraws_only_what_holders_are_not_owed() {
    for cancelled in [false, true] {
        let mut env = env();
        let holder = holder(&mut env, [30_000_000, 60_000_000, 0]);
        // What each redemption pays, and their total.
        let (payouts, owed) = if cancelled {
            cancel(&mut env);
            (vec![(0, 30_000_000), (1, 60_000_000)], 30_000_000)
        } else {
            resolve(&mut env, 1);
            (vec![(1, 60_000_000)], 60_000_000)
        };
        // Some redeem before the withdrawal and some after.
        let (outcome, amount) = payouts[0];
        let paid = redeem(&mut env, &holder, outcome, amount / 2);

        let admin = env.admin.insecure_clone();
        let collateral = token_account(&mut env.svm, COLLATERAL_MINT, admin.pubkey(), 0);
        let available = vault_balance(&env) - (owed - paid);
        assert!(available > 0);
        let ix = withdraw_ix(&env, collateral);
        let logs = env.send_as_admin(ix.clone()).unwrap();
        let event: LiquidityWithdrawn = decode_event(&logs);
        assert_eq!((event.market, event.creator), (env.market, admin.pubkey()));
        assert_eq!(event.amount, available);
        assert_eq!(token_balance(&env.svm, &collateral), available);
        assert_eq!(vault_balance(&env), owed - paid);
        assert_rejected(&mut env, &admin, ix, "NothingToWithdraw");

        // The holder can still redeem everything, which empties the vault.
        redeem(&mut env, &holder, outcome, amount / 2);
        for &(outcome, amount) in &payouts[1..] {
            redeem(&mut env, &holder, outcome, amount);
        }
        assert_eq!(vault_balance(&env), 0);
    }
}

#[test]
fn only_the_creator_withdraws() {
    let mut env = env();
    resolve(&mut env, 0);
    let stranger = funded(&mut env.svm);
    let theirs = token_account(&mut env.svm, COLLATERAL_MINT, stranger.pubkey(), 0);

    let ix = swap(
        withdraw_ix(&env, theirs),
        env.admin.pubkey(),
        stranger.pubkey(),
    );
    assert_rejected(&mut env, &stranger, ix, "NotCreator");
    let mut unsigned = withdraw_ix(&env, theirs);
    unsigned.accounts[0].is_signer = false;
    assert_rejected(&mut env, &stranger, unsigned, "AccountNotSigner");
}

#[test]
fn rejects_bad_redemptions() {
    let mut env = env();
    let other = new_market(&mut env.svm, &env.admin.insecure_clone(), 2);
    let holder_a = holder(&mut env, [0, 10_000_000, 0]);
    let holder_b = holder(&mut env, [10_000_000, 10_000_000, 0]);
    resolve(&mut env, 1);
    let ix = redeem_ix(&env, &holder_a, 1, 1_000);
    let a = &holder_a.keypair;

    // More than they hold, though not more than the market has sold.
    let too_many = redeem_ix(&env, &holder_a, 1, 10_000_001);
    assert_rejected(&mut env, a, too_many, "insufficient funds");
    let zero = redeem_ix(&env, &holder_a, 1, 0);
    assert_rejected(&mut env, a, zero, "ZeroAmount");
    // An outcome that doesn't exist, passed with accounts that do.
    let mut unknown = ix.clone();
    unknown.data = foresight::instruction::Redeem {
        outcome: OUTCOMES,
        amount: 1,
    }
    .data();
    assert_rejected(&mut env, a, unknown, "InvalidOutcome");

    // Someone else's tokens.
    let theirs = swap(ix.clone(), holder_a.outcomes[1], holder_b.outcomes[1]);
    assert_rejected(&mut env, a, theirs, "ConstraintTokenOwner");
    // Losing tokens passed off as winning ones.
    let losing_mint = outcome_mint_pda(&env.market, 0).0;
    let winning_mint = outcome_mint_pda(&env.market, 1).0;
    let b_ix = redeem_ix(&env, &holder_b, 1, 1_000);
    let losing = swap(b_ix.clone(), holder_b.outcomes[1], holder_b.outcomes[0]);
    assert_rejected(
        &mut env,
        &holder_b.keypair,
        losing.clone(),
        "ConstraintTokenMint",
    );
    let losing = swap(losing, winning_mint, losing_mint);
    assert_rejected(&mut env, &holder_b.keypair, losing, "ConstraintSeeds");
    // Another market, or its vault.
    let other_vault = pda(&[VAULT_SEED, other.as_ref()]).0;
    let ix_vault = swap(ix.clone(), vault(&env), other_vault);
    assert_rejected(&mut env, a, ix_vault, "ConstraintSeeds");
    let ix_market = swap(ix, env.market, other);
    assert_rejected(&mut env, a, ix_market, "ConstraintSeeds");
}
