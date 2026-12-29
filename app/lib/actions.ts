import { BN } from "@anchor-lang/core";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";

import type { Market } from "./markets";
import {
  bondVaultAddress,
  configAddress,
  disputeAddress,
  marketAddress,
  outcomeMintAddress,
  proposalAddress,
  vaultAddress,
} from "./pda";
import type { ForesightProgram } from "./program";
import type { Answer, Resolution, Step } from "./resolution";
import { outcomeAccount } from "./trade";

/** Instructions for everything except trading, which is in `trade.ts`. */

const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
);

/** What every action needs: who signs, and the token bonds and payouts use. */
export type Context = {
  program: ForesightProgram;
  wallet: PublicKey;
  collateralMint: PublicKey;
  treasury: PublicKey;
};

const collateralOf = ({ collateralMint }: Context, owner: PublicKey) =>
  getAssociatedTokenAddressSync(collateralMint, owner, true);

/** Someone paid by an instruction may have closed their account since. */
const ensureCollateral = (context: Context, owner: PublicKey) =>
  createAssociatedTokenAccountIdempotentInstruction(
    context.wallet,
    collateralOf(context, owner),
    owner,
    context.collateralMint,
  );

const bondAccounts = ({ collateralMint }: Context, market: PublicKey) => ({
  config: configAddress(),
  market,
  proposal: proposalAddress(market),
  collateralMint,
  bondVault: bondVaultAddress(market),
  tokenProgram: TOKEN_PROGRAM_ID,
});

const vaultAccounts = ({ collateralMint }: Context, market: PublicKey) => ({
  config: configAddress(),
  market,
  collateralMint,
  vault: vaultAddress(market),
  tokenProgram: TOKEN_PROGRAM_ID,
});

/** Proposes an answer, closing the market first if nobody has. */
export async function proposeInstructions(
  context: Context,
  market: Market,
  outcome: number,
): Promise<TransactionInstruction[]> {
  const { program, wallet } = context;
  const address = new PublicKey(market.address);
  const propose = await program.methods
    .proposeOutcome(outcome)
    .accountsStrict({
      ...bondAccounts(context, address),
      proposer: wallet,
      proposerCollateral: collateralOf(context, wallet),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  if (market.status !== "open") return [propose];
  const close = await program.methods
    .closeMarket()
    .accountsStrict({ market: address })
    .instruction();
  return [close, propose];
}

export async function disputeInstructions(
  context: Context,
  market: Market,
): Promise<TransactionInstruction[]> {
  const { program, wallet } = context;
  const address = new PublicKey(market.address);
  return [
    await program.methods
      .dispute()
      .accountsStrict({
        ...bondAccounts(context, address),
        disputer: wallet,
        dispute: disputeAddress(address),
        disputerCollateral: collateralOf(context, wallet),
        systemProgram: SystemProgram.programId,
      })
      .instruction(),
  ];
}

/** The arbiter's ruling, made official in the same transaction. */
export async function rulingInstructions(
  context: Context,
  market: Market,
  resolution: Resolution,
  ruling: Answer,
): Promise<TransactionInstruction[]> {
  const { program, wallet, treasury } = context;
  const address = new PublicKey(market.address);
  const { proposer, disputer } = parties(resolution);
  return [
    ensureCollateral(context, proposer),
    ensureCollateral(context, disputer),
    await program.methods
      .settleDispute(
        ruling === "invalid" ? { invalid: {} } : { outcome: [ruling] },
      )
      .accountsStrict({
        ...bondAccounts(context, address),
        admin: wallet,
        dispute: disputeAddress(address),
        proposerCollateral: collateralOf(context, proposer),
        disputerCollateral: collateralOf(context, disputer),
        treasuryCollateral: collateralOf(context, treasury),
      })
      .instruction(),
    ...(await stepInstructions(context, market, resolution, [
      ruling === "invalid" ? "cancel" : "finalize",
    ])),
  ];
}

/** What makes a settled answer official. */
export async function stepInstructions(
  context: Context,
  market: Market,
  resolution: Resolution | undefined,
  steps: readonly Step[],
): Promise<TransactionInstruction[]> {
  const { methods } = context.program;
  const address = new PublicKey(market.address);
  const instructions: TransactionInstruction[] = [];
  for (const step of steps) {
    if (step === "cancel") {
      instructions.push(
        await methods
          .cancelMarket()
          .accountsStrict({ market: address })
          .instruction(),
      );
    } else if (step === "finalize") {
      const proposer = new PublicKey(resolution!.proposal!.proposer);
      instructions.push(
        ensureCollateral(context, proposer),
        await methods
          .finalize()
          .accountsStrict({
            ...bondAccounts(context, address),
            proposerCollateral: collateralOf(context, proposer),
          })
          .instruction(),
      );
    } else {
      const { proposer, disputer } = parties(resolution!);
      instructions.push(
        ensureCollateral(context, proposer),
        ensureCollateral(context, disputer),
        await methods
          .expireDispute()
          .accountsStrict({
            ...bondAccounts(context, address),
            dispute: disputeAddress(address),
            proposerCollateral: collateralOf(context, proposer),
            disputerCollateral: collateralOf(context, disputer),
          })
          .instruction(),
      );
    }
  }
  return instructions;
}

const parties = ({ proposal, dispute }: Resolution) => ({
  proposer: new PublicKey(proposal!.proposer),
  disputer: new PublicKey(dispute!.disputer),
});

/** Burns shares for collateral, making the answer official first if needed. */
export async function redeemInstructions(
  context: Context,
  market: Market,
  resolution: Resolution | undefined,
  steps: readonly Step[],
  outcome: number,
  amount: bigint,
): Promise<TransactionInstruction[]> {
  const { program, wallet } = context;
  const address = new PublicKey(market.address);
  return [
    ...(await stepInstructions(context, market, resolution, steps)),
    ensureCollateral(context, wallet),
    await program.methods
      .redeem(outcome, new BN(amount.toString()))
      .accountsStrict({
        ...vaultAccounts(context, address),
        holder: wallet,
        outcomeMint: outcomeMintAddress(address, outcome),
        holderOutcome: outcomeAccount(address, outcome, wallet),
        holderCollateral: collateralOf(context, wallet),
        outcomeTokenProgram: TOKEN_2022_PROGRAM_ID,
      })
      .instruction(),
  ];
}

export async function withdrawInstructions(
  context: Context,
  market: Market,
): Promise<TransactionInstruction[]> {
  const { program, wallet } = context;
  return [
    ensureCollateral(context, wallet),
    await program.methods
      .withdrawLiquidity()
      .accountsStrict({
        ...vaultAccounts(context, new PublicKey(market.address)),
        creator: wallet,
        creatorCollateral: collateralOf(context, wallet),
      })
      .instruction(),
  ];
}

export type NewMarket = {
  marketId: bigint;
  /** The encoded question text, and its SHA-256 hash. */
  text: Uint8Array;
  hash: Uint8Array;
  outcomeCount: number;
  liquidity: bigint;
  closeTime: number;
};

/** Creates a market and publishes its text as a memo in the same transaction. */
export async function createInstructions(
  context: Context,
  { marketId, text, hash, outcomeCount, liquidity, closeTime }: NewMarket,
): Promise<TransactionInstruction[]> {
  const { program, wallet } = context;
  const market = marketAddress(wallet, marketId);
  return [
    await program.methods
      .createMarket({
        marketId: new BN(marketId.toString()),
        questionHash: Array.from(hash),
        outcomeCount,
        liquidity: new BN(liquidity.toString()),
        closeTime: new BN(closeTime),
      })
      .accountsStrict({
        ...vaultAccounts(context, market),
        creator: wallet,
        creatorCollateral: collateralOf(context, wallet),
        outcomeTokenProgram: TOKEN_2022_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .remainingAccounts(
        Array.from({ length: outcomeCount }, (_, outcome) => ({
          pubkey: outcomeMintAddress(market, outcome),
          isWritable: true,
          isSigner: false,
        })),
      )
      .instruction(),
    new TransactionInstruction({
      programId: MEMO_PROGRAM_ID,
      keys: [],
      // Its type asks for a Buffer, but any bytes are written as they are.
      data: text as TransactionInstruction["data"],
    }),
  ];
}

/** What Solana keeps on deposit for an account of this many bytes. */
const rent = (size: number) => (128 + size) * 6_960;
const TOKEN_ACCOUNT = 165;

/** Deposits for the accounts each action creates. Nothing returns them. */
export const PROPOSAL_RENT = rent(99) + rent(TOKEN_ACCOUNT);
export const DISPUTE_RENT = rent(97);
export const marketRent = (outcomes: number) =>
  rent(193) + rent(TOKEN_ACCOUNT) + outcomes * rent(82);
