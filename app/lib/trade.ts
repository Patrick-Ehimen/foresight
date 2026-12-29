import { BN } from "@anchor-lang/core";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
  type TransactionInstruction,
} from "@solana/web3.js";

import { ForesightErrorCode } from "@/idl/foresight_errors";

import type { Order } from "./order";
import { configAddress, outcomeMintAddress, vaultAddress } from "./pda";
import type { ForesightProgram } from "./program";

/** How long a signed trade stays valid. */
export const DEADLINE_SECONDS = 60;

/** Where a trader holds an outcome's tokens. */
export const outcomeAccount = (
  market: PublicKey,
  outcome: number,
  owner: PublicKey,
) =>
  getAssociatedTokenAddressSync(
    outcomeMintAddress(market, outcome),
    owner,
    true,
    TOKEN_2022_PROGRAM_ID,
  );

export async function tradeInstructions(
  program: ForesightProgram,
  market: PublicKey,
  trader: PublicKey,
  order: Order,
): Promise<TransactionInstruction[]> {
  const { connection } = program.provider;
  const [configInfo, clock] = await connection.getMultipleAccountsInfo(
    [configAddress(), SYSVAR_CLOCK_PUBKEY],
    "confirmed",
  );
  if (!configInfo || !clock) throw new Error("Could not read the config");
  const config = program.coder.accounts.decode("config", configInfo.data);
  const mint: PublicKey = config.collateralMint;

  // The cluster's clock, not this computer's, because the program compares the
  // deadline with it. `unix_timestamp` is the sysvar's last field.
  const now = new DataView(
    clock.data.buffer,
    clock.data.byteOffset,
  ).getBigInt64(32, true);
  const deadline = new BN((now + BigInt(DEADLINE_SECONDS)).toString());

  const outcomeMint = outcomeMintAddress(market, order.outcome);
  const accounts = {
    trader,
    config: configAddress(),
    market,
    collateralMint: mint,
    vault: vaultAddress(market),
    outcomeMint,
    traderCollateral: getAssociatedTokenAddressSync(mint, trader, true),
    traderOutcome: outcomeAccount(market, order.outcome, trader),
    treasuryCollateral: getAssociatedTokenAddressSync(
      mint,
      config.treasury,
      true,
    ),
    tokenProgram: TOKEN_PROGRAM_ID,
    outcomeTokenProgram: TOKEN_2022_PROGRAM_ID,
  };
  const amount = new BN(order.amount.toString());
  const limit = new BN(order.limit.toString());

  // The trader's receiving account may not exist yet.
  if (order.side === "buy") {
    return [
      createAssociatedTokenAccountIdempotentInstruction(
        trader,
        accounts.traderOutcome,
        trader,
        outcomeMint,
        TOKEN_2022_PROGRAM_ID,
      ),
      await program.methods
        .buy(order.outcome, amount, limit, deadline)
        .accountsStrict(accounts)
        .instruction(),
    ];
  }
  return [
    createAssociatedTokenAccountIdempotentInstruction(
      trader,
      accounts.traderCollateral,
      trader,
      mint,
    ),
    await program.methods
      .sell(order.outcome, amount, limit, deadline)
      .accountsStrict(accounts)
      .instruction(),
  ];
}

export type TradeFailure =
  | "declined"
  | "slippage"
  | "deadline"
  | "closed"
  | "sol"
  | "treasury"
  | "early"
  | "changed"
  | "unconfirmed"
  | "unknown";

/** Works out why a trade failed from what the wallet or the RPC threw. */
export function classifyFailure(error: unknown): TradeFailure {
  const { name, message } = error instanceof Error ? error : new Error("");
  const text = `${name} ${message}`;
  if (/reject|declin|denied|cancell?ed by/i.test(text)) return "declined";
  // `0x177e` from a failed simulation, or `"Custom":6014` once on chain.
  const code = /custom program error: (0x[0-9a-f]+)|"Custom":(\d+)/i.exec(text);
  // Anchor's ConstraintDuplicateMutableAccount: the trader's token account is
  // also the one that receives fees.
  if (code && Number(code[1] ?? code[2]) === 2040) return "treasury";
  switch (code && Number(code[1] ?? code[2])) {
    case ForesightErrorCode.SlippageExceeded:
      return "slippage";
    case ForesightErrorCode.DeadlinePassed:
      return "deadline";
    case ForesightErrorCode.MarketNotOpen:
      return "closed";
    case ForesightErrorCode.CloseTimeNotReached:
    case ForesightErrorCode.DisputeWindowNotEnded:
    case ForesightErrorCode.RulingWindowNotEnded:
      return "early";
    case ForesightErrorCode.MarketNotClosed:
    case ForesightErrorCode.MarketNotProposed:
    case ForesightErrorCode.MarketNotDisputed:
    case ForesightErrorCode.MarketNotFinalizable:
    case ForesightErrorCode.MarketNotCancellable:
    case ForesightErrorCode.DisputeWindowEnded:
    case ForesightErrorCode.RulingWindowEnded:
      return "changed";
  }
  if (/no record of a prior credit|insufficient (lamports|funds for)/i.test(text))
    return "sol";
  if (/expired|not confirmed|timeout/i.test(text)) return "unconfirmed";
  return "unknown";
}

export function explorerUrl(signature: string, rpcUrl: string): string {
  const cluster = rpcUrl.includes("devnet")
    ? "cluster=devnet"
    : `cluster=custom&customUrl=${encodeURIComponent(rpcUrl)}`;
  return `https://explorer.solana.com/tx/${signature}?${cluster}`;
}
