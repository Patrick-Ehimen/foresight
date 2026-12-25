//! Helpers shared by the integration tests. Each test file compiles its own copy
//! and uses only part of it.
#![allow(dead_code)]

pub mod resolution;

use {
    anchor_lang::{
        prelude::{AccountMeta, Pubkey},
        solana_program::{
            bpf_loader_upgradeable, instruction::Instruction, program_pack::Pack, system_program,
        },
        AccountDeserialize, AnchorDeserialize, Event, InstructionData, ToAccountMetas,
    },
    anchor_spl::{token::spl_token, token_2022},
    foresight::{
        Config, CreateMarketParams, InitializeConfigParams, Market, UpdateConfigParams,
        COLLATERAL_DECIMALS, CONFIG_SEED, MARKET_SEED, OUTCOME_MINT_SEED, VAULT_SEED,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

pub const COLLATERAL_MINT: Pubkey = Pubkey::new_from_array([7; 32]);

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], &foresight::id()).0
}

pub fn program_data_pda(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[program_id.as_ref()], &bpf_loader_upgradeable::ID).0
}

/// LiteSVM deploys programs with no upgrade authority, so write one in.
/// ProgramData header: u32 tag, u64 slot, then Option<Pubkey> (tag at 12).
pub fn set_upgrade_authority(svm: &mut LiteSVM, program_id: &Pubkey, authority: &Pubkey) {
    let address = program_data_pda(program_id);
    let mut account = svm.get_account(&address).unwrap();
    account.data[12] = 1;
    account.data[13..45].copy_from_slice(authority.as_ref());
    svm.set_account(address, account).unwrap();
}

/// Writes raw account data, rent-exempt.
pub fn set_data(svm: &mut LiteSVM, address: Pubkey, owner: Pubkey, data: Vec<u8>) {
    // Start from a funded wallet's account to avoid a dependency on its type.
    let wallet = funded(svm);
    let mut account = svm.get_account(&wallet.pubkey()).unwrap();
    account.owner = owner;
    account.data = data;
    svm.set_account(address, account).unwrap();
}

pub fn set_mint(svm: &mut LiteSVM, address: Pubkey, owner: Pubkey, decimals: u8) {
    let mint = spl_token::state::Mint {
        decimals,
        is_initialized: true,
        ..Default::default()
    };
    let mut data = vec![0; spl_token::state::Mint::LEN];
    mint.pack_into_slice(&mut data);
    set_data(svm, address, owner, data);
}

/// Creates a token account at a new address, holding `amount`.
pub fn token_account(svm: &mut LiteSVM, mint: Pubkey, owner: Pubkey, amount: u64) -> Pubkey {
    token_account_for(svm, spl_token::ID, mint, owner, amount)
}

/// `token_account` for either token program: they share the base layout.
pub fn token_account_for(
    svm: &mut LiteSVM,
    program: Pubkey,
    mint: Pubkey,
    owner: Pubkey,
    amount: u64,
) -> Pubkey {
    let account = spl_token::state::Account {
        mint,
        owner,
        amount,
        state: spl_token::state::AccountState::Initialized,
        ..Default::default()
    };
    let mut data = vec![0; spl_token::state::Account::LEN];
    account.pack_into_slice(&mut data);
    let address = Pubkey::new_unique();
    set_data(svm, address, program, data);
    address
}

pub fn pda(seeds: &[&[u8]]) -> (Pubkey, u8) {
    Pubkey::find_program_address(seeds, &foresight::id())
}

pub fn market_pda(creator: &Pubkey, market_id: u64) -> (Pubkey, u8) {
    pda(&[MARKET_SEED, creator.as_ref(), &market_id.to_le_bytes()])
}

pub fn outcome_mint_pda(market: &Pubkey, index: u8) -> (Pubkey, u8) {
    pda(&[OUTCOME_MINT_SEED, market.as_ref(), &[index]])
}

pub fn create_market_ix(
    creator: &Pubkey,
    creator_collateral: &Pubkey,
    params: &CreateMarketParams,
) -> Instruction {
    let market = market_pda(creator, params.market_id).0;
    let mut accounts = foresight::accounts::CreateMarket {
        creator: *creator,
        config: config_pda(),
        market,
        collateral_mint: COLLATERAL_MINT,
        vault: pda(&[VAULT_SEED, market.as_ref()]).0,
        creator_collateral: *creator_collateral,
        token_program: spl_token::ID,
        outcome_token_program: token_2022::ID,
        system_program: system_program::ID,
    }
    .to_account_metas(None);
    accounts.extend(
        (0..params.outcome_count).map(|i| AccountMeta::new(outcome_mint_pda(&market, i).0, false)),
    );
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::CreateMarket {
            params: params.clone(),
        }
        .data(),
        accounts,
    )
}

pub fn load_market(svm: &LiteSVM, address: &Pubkey) -> Market {
    let account = svm.get_account(address).unwrap();
    Market::try_deserialize(&mut account.data.as_slice()).unwrap()
}

/// Decodes the transaction's only event.
#[track_caller]
pub fn decode_event<E: Event + AnchorDeserialize>(logs: &[String]) -> E {
    let encoded: Vec<&str> = logs
        .iter()
        .filter_map(|line| line.strip_prefix("Program data: "))
        .collect();
    assert_eq!(encoded.len(), 1);
    let bytes = decode_base64(encoded[0]);
    let data = bytes.strip_prefix(E::DISCRIMINATOR).expect("event type");
    E::try_from_slice(data).unwrap()
}

fn decode_base64(text: &str) -> Vec<u8> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let (mut bytes, mut buffer, mut bits) = (vec![], 0u32, 0);
    for c in text.bytes().filter(|&c| c != b'=') {
        let value = ALPHABET.iter().position(|&a| a == c).unwrap() as u32;
        buffer = (buffer << 6 | value) & 0xffff;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            bytes.push((buffer >> bits) as u8);
        }
    }
    bytes
}

/// Compute units used by the foresight program, from the logs.
pub fn units_used(logs: &[String]) -> u64 {
    let prefix = format!("Program {} consumed ", foresight::id());
    let line = logs.iter().find_map(|line| line.strip_prefix(&prefix));
    line.unwrap().split(' ').next().unwrap().parse().unwrap()
}

pub fn token_balance(svm: &LiteSVM, address: &Pubkey) -> u64 {
    let account = svm.get_account(address).unwrap();
    spl_token::state::Account::unpack(&account.data)
        .unwrap()
        .amount
}

/// Returns the VM and a funded keypair that is the upgrade authority.
pub fn setup() -> (LiteSVM, Keypair) {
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
        spl_token::ID,
        COLLATERAL_DECIMALS,
    );
    (svm, authority)
}

/// `setup`, plus a config whose admin is the returned keypair.
pub fn setup_initialized() -> (LiteSVM, Keypair) {
    let (mut svm, admin) = setup();
    send(
        &mut svm,
        init_ix(&admin.pubkey(), &admin.pubkey(), params()),
        &[&admin],
    )
    .unwrap();
    (svm, admin)
}

pub fn funded(svm: &mut LiteSVM) -> Keypair {
    let keypair = Keypair::new();
    svm.airdrop(&keypair.pubkey(), 1_000_000_000).unwrap();
    keypair
}

/// Sends one instruction; the first signer pays. Returns the logs either way.
pub fn send(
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
pub fn assert_fails_with(result: Result<Vec<String>, Vec<String>>, expected: &str) {
    let logs = result.expect_err("transaction should fail");
    assert!(
        logs.iter().any(|line| line.contains(expected)),
        "expected {expected:?} in logs: {logs:#?}"
    );
}

pub fn load_config(svm: &LiteSVM) -> Config {
    let account = svm.get_account(&config_pda()).unwrap();
    Config::try_deserialize(&mut account.data.as_slice()).unwrap()
}

pub fn params() -> InitializeConfigParams {
    InitializeConfigParams {
        treasury: Pubkey::new_unique(),
        fee_bps: 100,
        default_bond: 50_000_000,
        default_dispute_window: 3_600,
    }
}

pub fn init_ix(authority: &Pubkey, admin: &Pubkey, params: InitializeConfigParams) -> Instruction {
    init_ix_with_program_data(authority, admin, params, program_data_pda(&foresight::id()))
}

pub fn init_ix_with_program_data(
    authority: &Pubkey,
    admin: &Pubkey,
    params: InitializeConfigParams,
    program_data: Pubkey,
) -> Instruction {
    Instruction::new_with_bytes(
        foresight::id(),
        &foresight::instruction::InitializeConfig { params }.data(),
        foresight::accounts::InitializeConfig {
            authority: *authority,
            admin: *admin,
            config: config_pda(),
            collateral_mint: COLLATERAL_MINT,
            program: foresight::id(),
            program_data,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn update_ix(
    admin: &Pubkey,
    new_admin: Option<Pubkey>,
    params: UpdateConfigParams,
) -> Instruction {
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

/// Replaces one account of an instruction.
pub fn swap(mut ix: Instruction, from: Pubkey, to: Pubkey) -> Instruction {
    let meta = ix.accounts.iter_mut().find(|meta| meta.pubkey == from);
    meta.unwrap().pubkey = to;
    ix
}
