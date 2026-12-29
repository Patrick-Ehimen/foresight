/** Trade records and what can be worked out from them. */

import type { MarketEvent } from "./resolution.ts";

export type Trade = {
  signature: string;
  market: string;
  trader: string;
  outcome: number;
  isBuy: boolean;
  /** Outcome tokens. */
  amount: bigint;
  /** To or from the pool, before the fee. */
  collateral: bigint;
  fee: bigint;
  /** Prices after the trade, scaled by `PRICE_SCALE`. */
  prices: bigint[];
  /** Unix time in seconds. */
  time: number;
};

/** Collateral traded, before fees. */
export const volume = (trades: readonly Trade[]) =>
  trades.reduce((total, trade) => total + trade.collateral, 0n);

const redemptions = (events: readonly MarketEvent[]) =>
  events.filter(({ kind }) => kind === "redeemed");

/**
 * Whether trades and redemptions explain how many tokens of each outcome are
 * out there.
 */
export function explains(
  trades: readonly Trade[],
  events: readonly MarketEvent[],
  quantities: readonly bigint[],
): boolean {
  const net = quantities.map(() => 0n);
  for (const { answer, amount } of redemptions(events)) {
    net[answer as number] -= amount!;
  }
  for (const { outcome, isBuy, amount } of trades) {
    net[outcome] += isBuy ? amount : -amount;
  }
  return net.every((amount, index) => amount === quantities[index]);
}

/** What a trade cost the trader, or brought in as a negative number. */
export const netCost = ({ isBuy, collateral, fee }: Trade) =>
  isBuy ? collateral + fee : fee - collateral;

/**
 * What a trader paid for the shares they hold, fees included, by average cost.
 * Null if their trades don't add up to `held`: tokens can also be transferred,
 * and then the cost isn't known.
 */
export function costBasis(
  { trades, events }: { trades: readonly Trade[]; events: readonly MarketEvent[] },
  trader: string,
  outcome: number,
  held: bigint,
): bigint | null {
  let shares = 0n;
  let cost = 0n;
  for (const trade of trades) {
    if (trade.trader !== trader || trade.outcome !== outcome) continue;
    if (trade.isBuy) {
      shares += trade.amount;
      cost += trade.collateral + trade.fee;
    } else {
      if (trade.amount > shares) return null;
      cost -= (cost * trade.amount) / shares;
      shares -= trade.amount;
    }
  }
  // Redeeming comes after all trading.
  for (const { actor, answer, amount } of redemptions(events)) {
    if (actor !== trader || answer !== outcome) continue;
    if (amount! > shares) return null;
    cost -= (cost * amount!) / shares;
    shares -= amount!;
  }
  return shares === held ? cost : null;
}

/** The price of an outcome at a time, or null before the first trade. */
export function priceAt(
  trades: readonly Trade[],
  outcome: number,
  time: number,
): bigint | null {
  const last = trades.findLast((trade) => trade.time <= time);
  return last ? last.prices[outcome] : null;
}
