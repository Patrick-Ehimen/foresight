use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{bpf_loader_upgradeable, instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    foresight::{
        Config, InitializeConfigParams, UpdateConfigParams, COLLATERAL_DECIMALS,
        COLLATERAL_TOKEN_PROGRAM, CONFIG_SEED, MAX_FEE_BPS,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const COLLATERAL_MINT: Pubkey = Pubkey::new_from_array([7; 32]);

fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], &foresight::id()).0
}

fn program_data_pda(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[program_id.as_ref()], &bpf_loader_upgradeable::ID).0
}

/// LiteSVM deploys programs with no upgrade authority, so write one in.
/// ProgramData header: u32 tag, u64 slot, then Option<Pubkey> (tag at 12).
fn set_upgrade_authority(svm: &mut LiteSVM, program_id: &Pubkey, authority: &Pubkey) {
    let address = program_data_pda(program_id);
    let mut account = svm.get_account(&address).unwrap();
    account.data[12] = 1;
    account.data[13..45].copy_from_slice(authority.as_ref());
    svm.set_account(address, account).unwrap();
}

/// Writes an SPL Token mint: decimals at byte 44, is_initialized at byte 45.
fn set_mint(svm: &mut LiteSVM, address: Pubkey, owner: Pubkey, decimals: u8) {
    // Start from a funded wallet's account to avoid a dependency on its type.
    let wallet = funded(svm);
    let mut account = svm.get_account(&wallet.pubkey()).unwrap();
    account.owner = owner;
    account.data = vec![0; 82];
    account.data[44] = decimals;
    account.data[45] = 1;
    svm.set_account(address, account).unwrap();
}

/// Returns the VM and a funded keypair that is the upgrade authority.
fn setup() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/foresight.so"
    ));
    svm.add_program(foresight::id(), bytes).unwrap();
    let authority = funded(&mut svm);
    set_upgrade_authority(&mut svm, &foresight::id(), &authority.pubkey());
    set_mint(
        &mut svm,
        COLLATERAL_MINT,
        COLLATERAL_TOKEN_PROGRAM,
        COLLATERAL_DECIMALS,
    );
    (svm, authority)
}

/// `setup`, plus a config whose admin is the returned keypair.
fn setup_initialized() -> (LiteSVM, Keypair) {
    let (mut svm, admin) = setup();
    send(
        &mut svm,
        init_ix(&admin.pubkey(), params(&admin.pubkey())),
        &[&admin],
    )
    .unwrap();
    (svm, admin)
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let keypair = Keypair::new();
    svm.airdrop(&keypair.pubkey(), 1_000_000_000).unwrap();
    keypair
}

/// Sends one instruction; the first signer pays. Returns the logs either way.
fn send(
    svm: &mut LiteSVM,
    ix: Instruction,
    signers: &[&Keypair],
) -> Result<Vec<String>, Vec<String>> {
    // A fresh blockhash keeps a repeated instruction from being a duplicate.
    svm.expire_blockhash();
    let msg =
        Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    match svm.send_transaction(tx) {
        Ok(meta) => Ok(meta.logs),
        Err(failed) => Err(failed.meta.logs),
    }
}

#[track_caller]
fn assert_fails_with(result: Result<Vec<String>, Vec<String>>, expected: &str) {
    let logs = result.expect_err("transaction should fail");
    assert!(
        logs.iter().any(|line| line.contains(expected)),
        "expected {expected:?} in logs: {logs:#?}"
    );
}

#[track_caller]
fn assert_emits_event(logs: &[String]) {
    assert!(logs.iter().any(|line| line.starts_with("Program data: ")));
}

fn load_config(svm: &LiteSVM) -> Config {
    let account = svm.get_account(&config_pda()).unwrap();
    Config::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn params(admin: &Pubkey) -> InitializeConfigParams {
    InitializeConfigParams {
        admin: *admin,
        treasury: Pubkey::new_unique(),
        fee_bps: 100,
        default_bond: 50_000_000,
        default_dispute_window: 3_600,
    }
}

fn init_ix(authority: &Pubkey, params: InitializeConfigParams) -> Instruction {
    init_ix_with_program_data(authority, params, program_data_pda(&foresight::id()))
}

fn init_ix_with_program_data(
    authority: &Pubkey,
    params: InitializeConfigParams,
    program_data: Pubkey,
) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::InitializeConfig { params }.data(),
        foresight::accounts::InitializeConfig {
            authority: *authority,
            config: config_pda(),
            collateral_mint: COLLATERAL_MINT,
            program: foresight::id(),
            program_data,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn update_ix(admin: &Pubkey, new_admin: Option<Pubkey>, params: UpdateConfigParams) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::UpdateConfig { params }.data(),
        foresight::accounts::UpdateConfig {
            admin: *admin,
            config: config_pda(),
            new_admin,
        }
        .to_account_metas(None),
    )
}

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
    let token_2022 = Pubkey::from_str_const("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
    for (owner, decimals) in [
        (token_2022, COLLATERAL_DECIMALS),
        (COLLATERAL_TOKEN_PROGRAM, 9),
    ] {
        let (mut svm, authority) = setup();
        set_mint(&mut svm, COLLATERAL_MINT, owner, decimals);
        let ix = init_ix(&authority.pubkey(), params(&authority.pubkey()));
        assert_fails_with(send(&mut svm, ix, &[&authority]), "InvalidCollateralMint");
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
