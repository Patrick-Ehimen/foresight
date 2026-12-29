//! Builds and signs the transactions that `scripts/deploy.sh` and
//! `scripts/seed.sh` send, and decodes the accounts they read.
//!
//! It uses the program's own types and seeds, so the scripts can't drift from
//! the program. It does no networking: account data comes in on stdin, and
//! signed transactions go out on stdout as raw bytes.

use std::{
    env,
    error::Error,
    io::{self, Read, Write},
};

use anchor_lang::{
    prelude::{AccountMeta, Pubkey},
    solana_program::{bpf_loader_upgradeable, instruction::Instruction, system_program},
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use anchor_spl::{token::spl_token, token_2022};
use foresight::{
    Config, CreateMarketParams, InitializeConfigParams, Market, CONFIG_SEED, MARKET_SEED,
    OUTCOME_MINT_SEED, VAULT_SEED,
};
use solana_keypair::{read_keypair_file, Keypair};
use solana_message::Message;
use solana_signer::Signer;

const USAGE: &str = "usage: devnet <command>
  program-address
  config-address
  market-address <creator> <market id>
  config-mint      reads a Config account's data from stdin
  question-hash    reads a Market account's data from stdin
  init-config <keypair> <blockhash> <mint> <fee bps> <bond> <dispute window>
  create-market <keypair> <blockhash> <mint> <market id> <question hash> <outcomes> <liquidity> <close time>";

/// The associated token program, which derives each wallet's default token
/// account.
const ATA_PROGRAM: Pubkey = Pubkey::from_str_const("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<String> = env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args[..] {
        ["program-address"] => println!("{}", foresight::ID),
        ["config-address"] => println!("{}", pda(&[CONFIG_SEED])),
        ["market-address", creator, id] => {
            println!("{}", market_address(&creator.parse()?, id.parse()?))
        }
        ["config-mint"] => println!("{}", read_account::<Config>()?.collateral_mint),
        ["question-hash"] => {
            for byte in read_account::<Market>()?.question_hash {
                print!("{byte:02x}");
            }
            println!();
        }
        ["init-config", keypair, blockhash, mint, fee_bps, bond, window] => {
            let payer = read_keypair_file(keypair)?;
            let params = InitializeConfigParams {
                treasury: payer.pubkey(),
                fee_bps: fee_bps.parse()?,
                default_bond: bond.parse()?,
                default_dispute_window: window.parse()?,
            };
            let ix = init_config(payer.pubkey(), mint.parse()?, params);
            write_transaction(&payer, ix, blockhash)?;
        }
        ["create-market", keypair, blockhash, mint, id, hash, outcomes, liquidity, close_time] => {
            let payer = read_keypair_file(keypair)?;
            let params = CreateMarketParams {
                market_id: id.parse()?,
                question_hash: parse_hash(hash)?,
                outcome_count: outcomes.parse()?,
                liquidity: liquidity.parse()?,
                close_time: close_time.parse()?,
            };
            let ix = create_market(payer.pubkey(), mint.parse()?, params);
            write_transaction(&payer, ix, blockhash)?;
        }
        _ => return Err(USAGE.into()),
    }
    Ok(())
}

/// The deployer becomes the admin and the treasury.
fn init_config(authority: Pubkey, mint: Pubkey, params: InitializeConfigParams) -> Instruction {
    let (program_data, _) =
        Pubkey::find_program_address(&[foresight::ID.as_ref()], &bpf_loader_upgradeable::ID);
    let accounts = foresight::accounts::InitializeConfig {
        authority,
        admin: authority,
        config: pda(&[CONFIG_SEED]),
        collateral_mint: mint,
        program: foresight::ID,
        program_data,
        system_program: system_program::ID,
    };
    Instruction::new_with_bytes(
        foresight::ID,
        &foresight::instruction::InitializeConfig { params }.data(),
        accounts.to_account_metas(None),
    )
}

/// Takes the deposit from the creator's associated token account.
fn create_market(creator: Pubkey, mint: Pubkey, params: CreateMarketParams) -> Instruction {
    let market = market_address(&creator, params.market_id);
    let (creator_collateral, _) = Pubkey::find_program_address(
        &[creator.as_ref(), spl_token::ID.as_ref(), mint.as_ref()],
        &ATA_PROGRAM,
    );
    let mut accounts = foresight::accounts::CreateMarket {
        creator,
        config: pda(&[CONFIG_SEED]),
        market,
        collateral_mint: mint,
        vault: pda(&[VAULT_SEED, market.as_ref()]),
        creator_collateral,
        token_program: spl_token::ID,
        outcome_token_program: token_2022::ID,
        system_program: system_program::ID,
    }
    .to_account_metas(None);
    accounts.extend((0..params.outcome_count).map(|index| {
        let mint = pda(&[OUTCOME_MINT_SEED, market.as_ref(), &[index]]);
        AccountMeta::new(mint, false)
    }));
    Instruction::new_with_bytes(
        foresight::ID,
        &foresight::instruction::CreateMarket { params }.data(),
        accounts,
    )
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &foresight::ID).0
}

fn market_address(creator: &Pubkey, market_id: u64) -> Pubkey {
    pda(&[MARKET_SEED, creator.as_ref(), &market_id.to_le_bytes()])
}

fn read_account<T: AccountDeserialize>() -> Result<T, Box<dyn Error>> {
    let mut data = vec![];
    io::stdin().read_to_end(&mut data)?;
    Ok(T::try_deserialize(&mut data.as_slice())?)
}

/// Parses 64 hex digits.
fn parse_hash(hex: &str) -> Result<[u8; 32], Box<dyn Error>> {
    if hex.len() != 64 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("the question hash must be 64 hex digits".into());
    }
    let mut hash = [0; 32];
    for (index, byte) in hash.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&hex[2 * index..2 * index + 2], 16)?;
    }
    Ok(hash)
}

/// A serialized transaction is a signature count, the signatures, then the
/// message.
fn write_transaction(payer: &Keypair, ix: Instruction, hash: &str) -> Result<(), Box<dyn Error>> {
    let message =
        Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &hash.parse()?).serialize();
    let mut transaction = vec![1];
    transaction.extend_from_slice(payer.sign_message(&message).as_ref());
    transaction.extend_from_slice(&message);
    io::stdout().write_all(&transaction)?;
    Ok(())
}
