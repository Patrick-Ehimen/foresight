import type { IdlAccounts } from "@anchor-lang/core";
import type { Connection, PublicKey } from "@solana/web3.js";

import type { Foresight } from "@/idl/foresight";

import type { Pool } from "./lmsr";
import { findMetadata, type Metadata, toHex } from "./metadata";
import type { Answer } from "./resolution";

export type MarketAccount = IdlAccounts<Foresight>["market"];

export type MarketStatus =
  | "open"
  | "closed"
  | "proposed"
  | "disputed"
  | "settled"
  | "resolved"
  | "cancelled";

/** A market with its verified text. Also a `Pool`, so it can be quoted. */
export type Market = Pool & {
  address: string;
  creator: PublicKey;
  marketId: bigint;
  status: MarketStatus;
  /** Unix time in seconds. */
  closeTime: number;
  /** What proposing an answer costs, in base units. */
  bond: bigint;
  /** How long a proposal can be disputed, in seconds. */
  disputeWindow: number;
  /** Official for payouts only once resolved or cancelled. */
  answer: Answer | null;
  metadata: Metadata;
};

/** Anchor decodes `Answer::Outcome(1)` as `{ outcome: { 0: 1 } }`. */
export function toAnswer(answer: object | null): Answer | null {
  if (!answer) return null;
  if (!("outcome" in answer)) return "invalid";
  return Object.values(answer.outcome as object)[0] as number;
}

/**
 * Combines an account with its question text. Null if the text is missing or
 * doesn't match the hash: the app can't say what such a market is about, so it
 * must not offer it.
 */
export async function loadMarket(
  connection: Connection,
  address: PublicKey,
  account: MarketAccount,
): Promise<Market | null> {
  const metadata = await findMetadata(
    connection,
    address,
    toHex(account.questionHash),
    account.outcomeCount,
  );
  if (!metadata) return null;
  return {
    address: address.toBase58(),
    creator: account.creator,
    marketId: BigInt(account.marketId.toString()),
    // Anchor decodes a Rust enum as an object with one key.
    status: Object.keys(account.status)[0] as MarketStatus,
    closeTime: account.closeTime.toNumber(),
    liquidity: BigInt(account.liquidity.toString()),
    quantities: account.quantities
      .slice(0, account.outcomeCount)
      .map((quantity) => BigInt(quantity.toString())),
    feeBps: account.feeBps,
    bond: BigInt(account.bond.toString()),
    disputeWindow: account.disputeWindow.toNumber(),
    answer: toAnswer(account.answer),
    metadata,
  };
}
