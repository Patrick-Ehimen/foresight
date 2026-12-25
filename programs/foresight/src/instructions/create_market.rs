use anchor_lang::{prelude::*, solana_program::program_pack::Pack, system_program};
use anchor_spl::{
    token::{self, Mint, Token, TokenAccount, TransferChecked},
    token_2022::{self, spl_token_2022, InitializeMint2, Token2022},
};

use crate::{
    constants::*,
    error::ForesightError,
    events::MarketCreated,
    math::lmsr::required_deposit,
    state::{validate_market_terms, Config, Market, MarketStatus},
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateMarketParams {
    pub market_id: u64,
    pub question_hash: [u8; 32],
    pub outcome_count: u8,
    /// LMSR liquidity parameter `b`, in collateral base units.
    pub liquidity: u64,
    pub close_time: i64,
}

/// Creates a market, its vault and one Token-2022 mint per outcome, and moves
/// the creator's liquidity deposit into the vault.
///
/// Remaining accounts: the outcome mint PDAs, writable, in outcome order. They
/// are not in the struct because their number varies.
#[derive(Accounts)]
#[instruction(params: CreateMarketParams)]
pub struct CreateMarket<'info> {
    /// Pays the rent and the deposit.
    #[account(mut)]
    pub creator: Signer<'info>,
    /// Source of the collateral mint and the terms copied into the market.
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = collateral_mint @ ForesightError::InvalidCollateralMint
    )]
    pub config: Box<Account<'info, Config>>,
    /// The market to create. Its address is unique per creator and market ID.
    #[account(
        init,
        payer = creator,
        space = Market::DISCRIMINATOR.len() + Market::INIT_SPACE,
        seeds = [MARKET_SEED, creator.key().as_ref(), &params.market_id.to_le_bytes()],
        bump
    )]
    pub market: Box<Account<'info, Market>>,
    /// Must be the mint in `config`.
    pub collateral_mint: Box<Account<'info, Mint>>,
    /// The market's collateral account to create, controlled by the market.
    #[account(
        init,
        payer = creator,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = collateral_mint,
        token::authority = market,
        token::token_program = token_program
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// Pays the deposit. Must belong to the creator.
    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = creator
    )]
    pub creator_collateral: Box<Account<'info, TokenAccount>>,
    /// Classic SPL Token, for collateral.
    pub token_program: Program<'info, Token>,
    /// Token-2022, for outcome tokens.
    pub outcome_token_program: Program<'info, Token2022>,
    /// Creates the market, vault and mint accounts.
    pub system_program: Program<'info, System>,
}

pub fn handle_create_market<'info>(
    ctx: Context<'info, CreateMarket<'info>>,
    params: CreateMarketParams,
) -> Result<()> {
    validate_market_terms(
        params.liquidity,
        params.close_time,
        Clock::get()?.unix_timestamp,
    )?;
    let deposit = required_deposit(params.liquidity, params.outcome_count)?;

    let outcome_mint_bumps =
        create_outcome_mints(ctx.accounts, ctx.remaining_accounts, params.outcome_count)?;

    token::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.creator_collateral.to_account_info(),
                mint: ctx.accounts.collateral_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.creator.to_account_info(),
            },
        ),
        deposit,
        ctx.accounts.collateral_mint.decimals,
    )?;

    let config = &ctx.accounts.config;
    ctx.accounts.market.set_inner(Market {
        creator: ctx.accounts.creator.key(),
        market_id: params.market_id,
        question_hash: params.question_hash,
        status: MarketStatus::Open,
        close_time: params.close_time,
        liquidity: params.liquidity,
        quantities: [0; MAX_OUTCOMES as usize],
        outcome_count: params.outcome_count,
        fee_bps: config.fee_bps,
        bond: config.default_bond,
        dispute_window: config.default_dispute_window,
        bump: ctx.bumps.market,
        vault_bump: ctx.bumps.vault,
        outcome_mint_bumps,
        answer: None,
    });

    emit!(MarketCreated {
        market: ctx.accounts.market.key(),
        creator: ctx.accounts.creator.key(),
        market_id: params.market_id,
        question_hash: params.question_hash,
        outcome_count: params.outcome_count,
        liquidity: params.liquidity,
        deposit,
        close_time: params.close_time,
    });
    Ok(())
}

/// Creates the mints and returns their bumps. The market is the only mint
/// authority and there is no freeze authority, so nobody can freeze a holder.
fn create_outcome_mints<'info>(
    accounts: &CreateMarket<'info>,
    mints: &[AccountInfo<'info>],
    outcome_count: u8,
) -> Result<[u8; MAX_OUTCOMES as usize]> {
    require!(
        mints.len() == usize::from(outcome_count),
        ForesightError::InvalidOutcomeMints
    );
    let market = accounts.market.key();
    let rent = Rent::get()?.minimum_balance(spl_token_2022::state::Mint::LEN);

    let mut bumps = [0; MAX_OUTCOMES as usize];
    for (index, (mint, bump)) in (0..outcome_count).zip(mints.iter().zip(&mut bumps)) {
        let (address, mint_bump) = Pubkey::find_program_address(
            &[OUTCOME_MINT_SEED, market.as_ref(), &[index]],
            &crate::ID,
        );
        require_keys_eq!(mint.key(), address, ForesightError::InvalidOutcomeMints);
        *bump = mint_bump;

        create_mint_account(
            accounts,
            mint,
            rent,
            &[OUTCOME_MINT_SEED, market.as_ref(), &[index], &[mint_bump]],
        )?;
        token_2022::initialize_mint2(
            CpiContext::new(
                accounts.outcome_token_program.key(),
                InitializeMint2 { mint: mint.clone() },
            ),
            COLLATERAL_DECIMALS,
            &market,
            None,
        )?;
    }
    Ok(bumps)
}

/// Like `system_program::create_account`, but works if the address already
/// holds lamports. `create_account` fails then, so anyone could block a market
/// by sending dust to one of its mint addresses.
fn create_mint_account<'info>(
    accounts: &CreateMarket<'info>,
    mint: &AccountInfo<'info>,
    rent: u64,
    seeds: &[&[u8]],
) -> Result<()> {
    let program = accounts.system_program.key();
    let missing = rent.saturating_sub(mint.lamports());
    if missing > 0 {
        system_program::transfer(
            CpiContext::new(
                program,
                system_program::Transfer {
                    from: accounts.creator.to_account_info(),
                    to: mint.clone(),
                },
            ),
            missing,
        )?;
    }
    system_program::allocate(
        CpiContext::new_with_signer(
            program,
            system_program::Allocate {
                account_to_allocate: mint.clone(),
            },
            &[seeds],
        ),
        spl_token_2022::state::Mint::LEN as u64,
    )?;
    system_program::assign(
        CpiContext::new_with_signer(
            program,
            system_program::Assign {
                account_to_assign: mint.clone(),
            },
            &[seeds],
        ),
        accounts.outcome_token_program.key,
    )
}
