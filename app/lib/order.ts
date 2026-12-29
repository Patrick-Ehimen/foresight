import { prices, type Pool, type Quote, quoteBudget, quoteSell } from "./lmsr.ts";

/** A quoted trade, with the limit that protects the trader. */
export type Order = Quote & {
  side: "buy" | "sell";
  outcome: number;
  slippageBps: number;
  /** The most a buy may cost, or the least a sale may return, fee included. */
  limit: bigint;
  /** How far the trade moves the price, as a fraction of 1. */
  priceImpact: number;
};

const BPS = 10_000n;

/**
 * Builds an order from what the trader typed: collateral to spend when buying,
 * shares to sell when selling. Null if it is too small to trade.
 */
export function createOrder(
  pool: Pool,
  side: Order["side"],
  outcome: number,
  input: bigint,
  slippageBps: number,
): Order | null {
  if (input <= 0n) return null;
  const quote =
    side === "buy"
      ? quoteBudget(pool, outcome, input)
      : quoteSell(pool, outcome, input);
  if (!quote || quote.total === 0n) return null;

  const slippage = BigInt(slippageBps);
  const after = [...pool.quantities];
  after[outcome] += side === "buy" ? quote.amount : -quote.amount;
  const before = prices(pool.quantities, pool.liquidity)[outcome];
  const change = prices(after, pool.liquidity)[outcome] - before;

  return {
    ...quote,
    side,
    outcome,
    slippageBps,
    // Rounded in the trader's favor: never past the slippage they chose.
    limit:
      side === "buy"
        ? (quote.total * (BPS + slippage)) / BPS
        : (quote.total * (BPS - slippage) + BPS - 1n) / BPS,
    priceImpact: Math.abs(Number(change)) / 1e18,
  };
}
