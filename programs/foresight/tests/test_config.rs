mod common;

use {
    anchor_lang::prelude::Pubkey,
    anchor_spl::{token, token_2022},
    common::*,
    foresight::{Config, UpdateConfigParams, COLLATERAL_DECIMALS, CONFIG_SEED, MAX_FEE_BPS},
    solana_signer::Signer,
};

#[test]
fn upgrade_authority_initializes_config() {
    let (mut svm, authority) = setup();
    // The admin can be a different key from the deployer.
    let admin = Pubkey::new_unique();
    let params = params(&admin);

    let logs = send(
        &mut svm,
        init_ix(&authority.pubkey(), params.clone()),
        &[&authority],
    )
    .unwrap();

    assert_emits_event(&logs);
    let bump = Pubkey::find_program_address(&[CONFIG_SEED], &foresight::id()).1;
    assert_eq!(
        load_config(&svm),
        Config {
            admin,
            treasury: params.treasury,
            collateral_mint: COLLATERAL_MINT,
            fee_bps: params.fee_bps,
            default_bond: params.default_bond,
            default_dispute_window: params.default_dispute_window,
            bump,
        }
    );
}

#[test]
fn others_cannot_initialize() {
    let (mut svm, _) = setup();
    let attacker = funded(&mut svm);
    let ix = init_ix(&attacker.pubkey(), params(&attacker.pubkey()));
    assert_fails_with(send(&mut svm, ix, &[&attacker]), "NotUpgradeAuthority");
    assert!(svm.get_account(&config_pda()).is_none());
}

/// The attacker is a real upgrade authority, but of a different program.
#[test]
fn cannot_initialize_with_another_programs_data() {
    let (mut svm, _) = setup();
    let attacker = funded(&mut svm);
    let other_program = Pubkey::new_unique();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/foresight.so"
    ));
    svm.add_program(other_program, bytes).unwrap();
    set_upgrade_authority(&mut svm, &other_program, &attacker.pubkey());

    let ix = init_ix_with_program_data(
        &attacker.pubkey(),
        params(&attacker.pubkey()),
        program_data_pda(&other_program),
    );
    assert_fails_with(send(&mut svm, ix, &[&attacker]), "NotUpgradeAuthority");
}

#[test]
fn cannot_initialize_twice() {
    let (mut svm, admin) = setup_initialized();
    let before = load_config(&svm);
    let ix = init_ix(&admin.pubkey(), params(&admin.pubkey()));
    assert_fails_with(send(&mut svm, ix, &[&admin]), "already in use");
    assert_eq!(load_config(&svm), before);
}

#[test]
fn initialize_rejects_out_of_range_values() {
    let (mut svm, authority) = setup();
    let mut params = params(&authority.pubkey());
    params.fee_bps = MAX_FEE_BPS + 1;
    let ix = init_ix(&authority.pubkey(), params);
    assert_fails_with(send(&mut svm, ix, &[&authority]), "FeeTooHigh");
    assert!(svm.get_account(&config_pda()).is_none());
}

#[test]
fn initialize_rejects_unusable_collateral() {
    for (owner, decimals, error) in [
        (
            token_2022::ID,
            COLLATERAL_DECIMALS,
            "AccountOwnedByWrongProgram",
        ),
        (token::ID, 9, "InvalidCollateralMint"),
    ] {
        let (mut svm, authority) = setup();
        set_mint(&mut svm, COLLATERAL_MINT, owner, decimals);
        let ix = init_ix(&authority.pubkey(), params(&authority.pubkey()));
        assert_fails_with(send(&mut svm, ix, &[&authority]), error);
    }
}

#[test]
fn admin_updates_only_the_given_fields() {
    let (mut svm, admin) = setup_initialized();
    let before = load_config(&svm);
    let ix = update_ix(
        &admin.pubkey(),
        None,
        UpdateConfigParams {
            fee_bps: Some(250),
            default_dispute_window: Some(7_200),
            ..Default::default()
        },
    );
    let logs = send(&mut svm, ix, &[&admin]).unwrap();

    assert_emits_event(&logs);
    assert_eq!(
        load_config(&svm),
        Config {
            fee_bps: 250,
            default_dispute_window: 7_200,
            ..before
        }
    );
}

#[test]
fn others_cannot_update() {
    let (mut svm, _) = setup_initialized();
    let before = load_config(&svm);
    let attacker = funded(&mut svm);
    let ix = update_ix(
        &attacker.pubkey(),
        Some(attacker.pubkey()),
        UpdateConfigParams::default(),
    );
    assert_fails_with(send(&mut svm, ix, &[&attacker]), "NotAdmin");
    assert_eq!(load_config(&svm), before);
}

#[test]
fn update_rejects_out_of_range_values() {
    let (mut svm, admin) = setup_initialized();
    let before = load_config(&svm);
    let ix = update_ix(
        &admin.pubkey(),
        None,
        UpdateConfigParams {
            default_bond: Some(0),
            ..Default::default()
        },
    );
    assert_fails_with(send(&mut svm, ix, &[&admin]), "BondOutOfRange");
    assert_eq!(load_config(&svm), before);
}

#[test]
fn admin_handover_revokes_the_old_admin() {
    let (mut svm, admin) = setup_initialized();
    let new_admin = funded(&mut svm);
    let ix = update_ix(
        &admin.pubkey(),
        Some(new_admin.pubkey()),
        UpdateConfigParams::default(),
    );
    send(&mut svm, ix, &[&admin, &new_admin]).unwrap();
    assert_eq!(load_config(&svm).admin, new_admin.pubkey());

    let update = UpdateConfigParams {
        fee_bps: Some(1),
        ..Default::default()
    };
    let ix = update_ix(&admin.pubkey(), None, update.clone());
    assert_fails_with(send(&mut svm, ix, &[&admin]), "NotAdmin");
    let ix = update_ix(&new_admin.pubkey(), None, update);
    send(&mut svm, ix, &[&new_admin]).unwrap();
}

#[test]
fn new_admin_must_sign() {
    let (mut svm, admin) = setup_initialized();
    let new_admin = Pubkey::new_unique();
    let mut ix = update_ix(
        &admin.pubkey(),
        Some(new_admin),
        UpdateConfigParams::default(),
    );
    ix.accounts
        .iter_mut()
        .find(|meta| meta.pubkey == new_admin)
        .unwrap()
        .is_signer = false;
    assert_fails_with(send(&mut svm, ix, &[&admin]), "AccountNotSigner");
}
