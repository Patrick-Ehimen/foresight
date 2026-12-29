mod common;

use {
    anchor_lang::{prelude::Pubkey, AccountDeserialize},
    anchor_spl::token,
    common::{resolution::*, *},
    foresight::{
        events::{
            DisputeExpired, DisputeSettled, MarketCancelled, MarketClosed, MarketFinalized,
            OutcomeDisputed, OutcomeProposed,
        },
        Answer, Dispute, Market, MarketStatus, Proposal, UpdateConfigParams, RULING_WINDOW,
        VAULT_SEED,
    },
    solana_signer::Signer,
};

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

#[test]
fn undisputed_proposals_win_when_the_window_ends() {
    let mut env = env();
    let vault_before = env.balances()[3];
    let deadline = env.propose(2);
    env.set_time(deadline - 1);
    env.assert_rejected(env.finalize_ix(), "DisputeWindowNotEnded");

    env.set_time(deadline);
    env.assert_rejected_from(
        Env::send_as_disputer,
        env.dispute_ix(),
        "DisputeWindowEnded",
    );
    // The disputer has no role here: anyone can finalize.
    let logs = env.send_as_disputer(env.finalize_ix()).unwrap();

    let event: MarketFinalized = decode_event(&logs);
    assert_eq!(event.market, env.market);
    assert_eq!(event.outcome, 2);
    assert_eq!(event.timestamp, deadline);
    assert_eq!(env.load().status, MarketStatus::Resolved);
    assert_eq!(env.load().answer, Some(Answer::Outcome(2)));
    assert_eq!(
        env.balances(),
        [START_BALANCE, START_BALANCE, 0, vault_before]
    );
    assert_eq!(env.bonds(), 0);

    env.assert_rejected(env.finalize_ix(), "MarketNotFinalizable");
}

#[test]
fn disputing_escrows_a_matching_bond() {
    let mut env = env();
    let deadline = env.propose(0);
    // The last second of the window.
    env.set_time(deadline - 1);
    let logs = env.send_as_disputer(env.dispute_ix()).unwrap();

    let event: OutcomeDisputed = decode_event(&logs);
    assert_eq!(event.market, env.market);
    assert_eq!(event.disputer, env.disputer.pubkey());
    assert_eq!(event.bond, BOND);
    assert_eq!(event.ruling_deadline, deadline - 1 + RULING_WINDOW);
    assert_eq!(event.timestamp, deadline - 1);

    let (address, bump) = dispute_pda(&env.market);
    let account = env.svm.get_account(&address).unwrap();
    assert_eq!(
        Dispute::try_deserialize(&mut account.data.as_slice()).unwrap(),
        Dispute {
            market: env.market,
            disputer: env.disputer.pubkey(),
            bond: BOND,
            created_at: deadline - 1,
            ruling_deadline: deadline - 1 + RULING_WINDOW,
            bump,
        }
    );
    assert_eq!(env.load().status, MarketStatus::Disputed);
    assert_eq!(env.bonds(), 2 * BOND);
    assert_eq!(env.balances()[1], START_BALANCE - BOND);

    env.assert_rejected_from(Env::send_as_disputer, env.dispute_ix(), "already in use");
    // The window ending doesn't let the disputed answer through.
    env.set_time(deadline);
    env.assert_rejected(env.finalize_ix(), "MarketNotFinalizable");
}

#[test]
fn rulings_pay_the_bonds_and_decide_the_outcome() {
    let (won, lost) = (START_BALANCE + BOND - FEE, START_BALANCE - BOND);
    for (ruling, proposer, disputer, fee) in [
        // Outcome 1 was proposed.
        (Answer::Outcome(1), won, lost, FEE),
        (Answer::Outcome(0), lost, won, FEE),
        (Answer::Outcome(2), lost, won, FEE),
        (Answer::Invalid, START_BALANCE, START_BALANCE, 0),
    ] {
        let mut env = env();
        let vault_before = env.balances()[3];
        env.propose_and_dispute(1);
        let logs = env.send_as_admin(env.settle_ix(ruling)).unwrap();

        assert_eq!(env.balances(), [proposer, disputer, fee, vault_before]);
        assert_eq!(env.bonds(), 0);
        assert_eq!(env.load().status, MarketStatus::Settled);
        assert_eq!(env.load().answer, Some(ruling));
        let event: DisputeSettled = decode_event(&logs);
        assert_eq!(event.market, env.market);
        assert_eq!(event.arbiter, env.admin.pubkey());
        assert_eq!(event.ruling, ruling);
        assert_eq!(event.proposer_payout, proposer - lost);
        assert_eq!(event.disputer_payout, disputer - lost);
        assert_eq!(event.fee, fee);

        // The arbiter can't change their mind.
        env.assert_rejected_from(
            Env::send_as_admin,
            env.settle_ix(Answer::Outcome(0)),
            "MarketNotDisputed",
        );

        let Answer::Outcome(outcome) = ruling else {
            env.assert_rejected(env.finalize_ix(), "MarketInvalid");
            continue;
        };
        // No need to wait for the window, and the bonds are not paid again.
        let balances = env.balances();
        let logs = env.send(env.finalize_ix()).unwrap();
        assert_eq!(decode_event::<MarketFinalized>(&logs).outcome, outcome);
        assert_eq!(env.balances(), balances);
        assert_eq!(env.load().status, MarketStatus::Resolved);
        assert_eq!(env.load().answer, Some(ruling));
        env.assert_rejected(env.finalize_ix(), "MarketNotFinalizable");
    }
}

#[test]
fn only_the_admin_settles() {
    let mut env = env();
    env.propose_and_dispute(0);
    let ix = env.settle_ix(Answer::Outcome(0));
    let forged = swap(ix.clone(), env.admin.pubkey(), env.proposer.pubkey());
    env.assert_rejected(forged, "NotAdmin");
    let mut unsigned = ix;
    unsigned.accounts[0].is_signer = false;
    env.assert_rejected(unsigned, "AccountNotSigner");

    env.assert_rejected_from(
        Env::send_as_admin,
        env.settle_ix(Answer::Outcome(3)),
        "InvalidOutcome",
    );
}

#[test]
fn steps_cannot_be_skipped() {
    let mut env = env();
    env.close();
    // There is no proposal account yet, so nothing can act on one.
    env.assert_rejected_from(
        Env::send_as_disputer,
        env.dispute_ix(),
        "AccountNotInitialized",
    );
    env.assert_rejected(env.finalize_ix(), "AccountNotInitialized");

    env.send(env.propose_ix(0)).unwrap();
    env.assert_rejected_from(
        Env::send_as_admin,
        env.settle_ix(Answer::Invalid),
        "AccountNotInitialized",
    );
}

#[test]
fn disputer_must_afford_the_bond() {
    let mut env = env();
    env.propose(0);
    let owner = env.disputer.pubkey();
    env.disputer_collateral = token_account(&mut env.svm, COLLATERAL_MINT, owner, BOND - 1);
    env.assert_rejected_from(
        Env::send_as_disputer,
        env.dispute_ix(),
        "insufficient funds",
    );
}

#[test]
fn bonds_only_go_to_their_owners() {
    let mut env = env();
    let deadline = env.propose(0);
    let stranger = Pubkey::new_unique();
    let theirs = token_account(&mut env.svm, COLLATERAL_MINT, stranger, 0);

    env.set_time(deadline);
    let ix = swap(env.finalize_ix(), env.proposer_collateral, theirs);
    env.assert_rejected(ix, "ConstraintTokenOwner");

    env.set_time(deadline - 1);
    env.send_as_disputer(env.dispute_ix()).unwrap();
    for account in [
        env.proposer_collateral,
        env.disputer_collateral,
        env.treasury_collateral,
    ] {
        let ix = swap(env.settle_ix(Answer::Outcome(0)), account, theirs);
        env.assert_rejected_from(Env::send_as_admin, ix, "ConstraintTokenOwner");
    }
}

#[test]
fn rejects_another_markets_accounts() {
    let mut env = env();
    // A second market with its own genuine proposal and dispute.
    let first = env.market;
    let other = new_market(&mut env.svm, &env.admin, 2);
    env.market = other;
    env.propose_and_dispute(1);
    env.market = first;
    let deadline = env.propose(0);

    let pdas = [proposal_pda, bond_vault_pda, dispute_pda].map(|f| (f(&first).0, f(&other).0));
    for (from, to) in pdas {
        let ix = swap(env.dispute_ix(), from, to);
        env.assert_rejected_from(Env::send_as_disputer, ix, "ConstraintSeeds");
    }
    env.set_time(deadline);
    for (from, to) in [pdas[0], pdas[1]] {
        env.assert_rejected(swap(env.finalize_ix(), from, to), "ConstraintSeeds");
    }
    env.set_time(deadline - 1);
    env.send_as_disputer(env.dispute_ix()).unwrap();
    for (from, to) in pdas {
        let ix = swap(env.settle_ix(Answer::Invalid), from, to);
        env.assert_rejected_from(Env::send_as_admin, ix, "ConstraintSeeds");
    }
}

#[test]
fn disputes_expire_when_the_arbiter_is_late() {
    let mut env = env();
    let before = env.balances();
    env.propose_and_dispute(1);
    let deadline = env.load().close_time + RULING_WINDOW;
    env.set_time(deadline - 1);
    env.assert_rejected(env.expire_ix(), "RulingWindowNotEnded");

    env.set_time(deadline);
    env.assert_rejected_from(
        Env::send_as_admin,
        env.settle_ix(Answer::Outcome(1)),
        "RulingWindowEnded",
    );
    let logs = env.send(env.expire_ix()).unwrap();
    let event: DisputeExpired = decode_event(&logs);
    assert_eq!((event.market, event.timestamp), (env.market, deadline));
    assert_eq!(env.balances(), before);
    assert_eq!(env.bonds(), 0);
    assert_eq!(env.load().status, MarketStatus::Settled);
    assert_eq!(env.load().answer, Some(Answer::Invalid));

    env.assert_rejected(env.expire_ix(), "MarketNotDisputed");
    env.assert_rejected(env.finalize_ix(), "MarketInvalid");
    env.send(env.cancel_ix()).unwrap();
}

#[test]
fn expired_bonds_only_go_to_their_owners() {
    let mut env = env();
    env.propose_and_dispute(1);
    env.set_time(env.load().close_time + RULING_WINDOW);
    let stranger = Pubkey::new_unique();
    let theirs = token_account(&mut env.svm, COLLATERAL_MINT, stranger, 0);
    for account in [env.proposer_collateral, env.disputer_collateral] {
        let ix = swap(env.expire_ix(), account, theirs);
        env.assert_rejected(ix, "ConstraintTokenOwner");
    }
}

#[test]
fn only_invalid_markets_are_cancelled() {
    let mut env = env();
    env.assert_rejected(env.cancel_ix(), "MarketNotCancellable");
    env.propose_and_dispute(1);
    env.assert_rejected(env.cancel_ix(), "MarketNotCancellable");
    env.send_as_admin(env.settle_ix(Answer::Invalid)).unwrap();

    let logs = env.send(env.cancel_ix()).unwrap();
    assert_eq!(decode_event::<MarketCancelled>(&logs).market, env.market);
    assert_eq!(env.load().status, MarketStatus::Cancelled);
    env.assert_rejected(env.cancel_ix(), "MarketNotCancellable");

    // A ruling with a real answer must be finalized instead.
    let mut env = self::env();
    env.propose_and_dispute(1);
    env.send_as_admin(env.settle_ix(Answer::Outcome(0)))
        .unwrap();
    env.assert_rejected(env.cancel_ix(), "MarketNotCancellable");
}

/// Makes the proposer the disputer too, so one account is due both bonds.
fn propose_and_dispute_alone(env: &mut Env) {
    env.disputer = env.proposer.insecure_clone();
    env.disputer_collateral = env.proposer_collateral;
    env.propose_and_dispute(1);
}

#[test]
fn proposer_who_disputes_cannot_block_the_ruling() {
    for (ruling, fee) in [
        (Answer::Outcome(1), FEE),
        (Answer::Outcome(0), FEE),
        (Answer::Invalid, 0),
    ] {
        let mut env = env();
        let vault = env.balances()[3];
        propose_and_dispute_alone(&mut env);
        env.send_as_admin(env.settle_ix(ruling)).unwrap();

        // Both bonds come back to the one account, less any fee.
        let balance = START_BALANCE - fee;
        assert_eq!(env.balances(), [balance, balance, fee, vault]);
        assert_eq!(env.bonds(), 0);
        assert_eq!(env.load().answer, Some(ruling));
        match ruling {
            Answer::Outcome(_) => env.send(env.finalize_ix()).unwrap(),
            Answer::Invalid => env.send(env.cancel_ix()).unwrap(),
        };
    }
}

#[test]
fn proposer_who_disputes_cannot_block_the_expiry() {
    let mut env = env();
    let before = env.balances();
    propose_and_dispute_alone(&mut env);
    env.set_time(env.load().close_time + RULING_WINDOW);
    env.send(env.expire_ix()).unwrap();

    assert_eq!(env.balances(), before);
    assert_eq!(env.bonds(), 0);
    env.send(env.cancel_ix()).unwrap();
}

/// The treasury's share and a bond can be due to the same account, or all
/// three to one.
#[test]
fn treasury_can_be_a_party_to_the_dispute() {
    for (is_proposer, is_disputer) in [(true, false), (false, true), (true, true)] {
        for (ruling, proposer_wins) in [(Answer::Outcome(1), true), (Answer::Outcome(0), false)] {
            let mut env = env();
            let params = UpdateConfigParams {
                treasury: Some(if is_proposer {
                    env.proposer.pubkey()
                } else {
                    env.disputer.pubkey()
                }),
                ..Default::default()
            };
            env.send_as_admin(update_ix(&env.admin.pubkey(), None, params))
                .unwrap();
            env.treasury_collateral = if is_proposer {
                env.proposer_collateral
            } else {
                env.disputer_collateral
            };
            if is_proposer && is_disputer {
                propose_and_dispute_alone(&mut env);
            } else {
                env.propose_and_dispute(1);
            }
            env.send_as_admin(env.settle_ix(ruling)).unwrap();

            assert_eq!(env.bonds(), 0);
            let [proposer, disputer, treasury, _] = env.balances();
            if is_proposer && is_disputer {
                assert_eq!(treasury, START_BALANCE);
                continue;
            }
            assert_eq!(proposer + disputer, 2 * START_BALANCE);
            let (winner, treasury_wins) = if proposer_wins {
                (proposer, is_proposer)
            } else {
                (disputer, is_disputer)
            };
            let fee = if treasury_wins { 0 } else { FEE };
            assert_eq!(winner, START_BALANCE + BOND - fee);
        }
    }
}
