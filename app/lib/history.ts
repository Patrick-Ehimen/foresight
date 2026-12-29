import { EventParser, type IdlEvents } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";

import type { Foresight } from "@/idl/foresight";

import { toAnswer } from "./markets";
import type { Trade } from "./position";
import type { ForesightProgram } from "./program";
import type { MarketEvent } from "./resolution";
import { bySignature } from "./transactions";

/**
 * What happened to a market, read from the events in its transactions. There is
 * no indexer, so this asks the RPC for each transaction once and keeps it.
 */
export type History = {
  /** Oldest first. */
  trades: Trade[];
  /** Everything else, oldest first. */
  events: MarketEvent[];
  /** When the market was created; null if that is beyond the limit. */
  createdAt: number | null;
  /** True if there are older transactions than the ones read. */
  truncated: boolean;
};

const MAX_TRANSACTIONS = 200;
const BATCH = 20;

type Entry = { market: string } & (
  | { trade: Trade; event?: undefined }
  | { event: MarketEvent; trade?: undefined }
);

/** Confirmed transactions don't change, so they are never fetched twice. */
const cache = new Map<string, Entry[]>();

export async function loadHistory(
  program: ForesightProgram,
  market: string,
): Promise<History> {
  const { connection } = program.provider;
  const signatures = await connection.getSignaturesForAddress(
    new PublicKey(market),
    { limit: MAX_TRANSACTIONS },
    "confirmed",
  );
  const succeeded = signatures
    .filter(({ err }) => !err)
    .map(({ signature }) => signature)
    .reverse();

  const missing = succeeded.filter((signature) => !cache.has(signature));
  const parser = new EventParser(program.programId, program.coder);
  for (let start = 0; start < missing.length; start += BATCH) {
    const transactions = await connection.getTransactions(
      missing.slice(start, start + BATCH),
      { commitment: "confirmed", maxSupportedTransactionVersion: 0 },
    );
    // Any the RPC doesn't have yet are left for the next load.
    for (const [signature, { meta, blockTime }] of bySignature(transactions)) {
      const events = [...parser.parseLogs(meta?.logMessages ?? [])];
      cache.set(
        signature,
        events.flatMap(
          (event) => toEntry(signature, blockTime ?? 0, event) ?? [],
        ),
      );
    }
  }

  const truncated = signatures.length === MAX_TRANSACTIONS;
  const entries = succeeded
    .flatMap((signature) => cache.get(signature) ?? [])
    .filter((entry) => entry.market === market);
  return {
    trades: entries.flatMap(({ trade }) => trade ?? []),
    events: entries.flatMap(({ event }) => event ?? []),
    createdAt: truncated ? null : (signatures.at(-1)?.blockTime ?? null),
    truncated,
  };
}

type Events = IdlEvents<Foresight>;
type Num = { toString(): string };
const big = (value: Num) => BigInt(value.toString());
const seconds = (value: Num) => Number(value.toString());

/** Null for events that aren't about a market. */
function toEntry(
  signature: string,
  blockTime: number,
  { name, data }: { name: string; data: unknown },
): Entry | null {
  const entry = (
    { market }: { market: PublicKey },
    event: Omit<MarketEvent, "signature" | "time">,
    time: Num = blockTime,
  ): Entry => ({
    market: market.toBase58(),
    event: { signature, time: seconds(time), ...event },
  });

  switch (name) {
    case "traded": {
      const event = data as Events["traded"];
      return {
        market: event.market.toBase58(),
        trade: toTrade(signature, event),
      };
    }
    case "marketCreated": {
      const event = data as Events["marketCreated"];
      return entry(event, {
        kind: "created",
        actor: event.creator.toBase58(),
        amount: big(event.deposit),
      });
    }
    case "marketClosed": {
      const event = data as Events["marketClosed"];
      return entry(event, { kind: "closed" }, event.timestamp);
    }
    case "outcomeProposed": {
      const event = data as Events["outcomeProposed"];
      return entry(
        event,
        {
          kind: "proposed",
          actor: event.proposer.toBase58(),
          answer: event.outcome,
          amount: big(event.bond),
        },
        event.proposedAt,
      );
    }
    case "outcomeDisputed": {
      const event = data as Events["outcomeDisputed"];
      return entry(
        event,
        {
          kind: "disputed",
          actor: event.disputer.toBase58(),
          amount: big(event.bond),
        },
        event.timestamp,
      );
    }
    case "disputeSettled": {
      const event = data as Events["disputeSettled"];
      return entry(
        event,
        {
          kind: "settled",
          actor: event.arbiter.toBase58(),
          answer: toAnswer(event.ruling) ?? undefined,
        },
        event.timestamp,
      );
    }
    case "disputeExpired": {
      const event = data as Events["disputeExpired"];
      return entry(event, { kind: "expired" }, event.timestamp);
    }
    case "marketFinalized": {
      const event = data as Events["marketFinalized"];
      return entry(
        event,
        { kind: "finalized", answer: event.outcome },
        event.timestamp,
      );
    }
    case "marketCancelled": {
      const event = data as Events["marketCancelled"];
      return entry(
        event,
        { kind: "cancelled", answer: "invalid" },
        event.timestamp,
      );
    }
    case "redeemed": {
      const event = data as Events["redeemed"];
      return entry(
        event,
        {
          kind: "redeemed",
          actor: event.holder.toBase58(),
          answer: event.outcome,
          amount: big(event.amount),
          payout: big(event.payout),
        },
        event.timestamp,
      );
    }
    case "liquidityWithdrawn": {
      const event = data as Events["liquidityWithdrawn"];
      return entry(
        event,
        {
          kind: "withdrawn",
          actor: event.creator.toBase58(),
          amount: big(event.amount),
        },
        event.timestamp,
      );
    }
    default:
      return null;
  }
}

function toTrade(signature: string, event: Events["traded"]): Trade {
  return {
    signature,
    market: event.market.toBase58(),
    trader: event.trader.toBase58(),
    outcome: event.outcome,
    isBuy: event.isBuy,
    amount: big(event.amount),
    collateral: big(event.collateral),
    fee: big(event.fee),
    prices: event.prices.map(big),
    time: seconds(event.timestamp),
  };
}

/** Undefined while loading, and null if it couldn't be loaded. */
export type LoadedHistory = History | null | undefined;
