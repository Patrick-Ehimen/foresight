import { toChance } from "./format.ts";
import type { LoadedHistory } from "./history.ts";
import { prices, quoteSell } from "./lmsr.ts";
import type { Market } from "./markets.ts";
import { costBasis, netCost } from "./position.ts";
import {
  type Answer,
  payout,
  phaseOf,
  type Resolution,
  settledAnswer,
  type Step,
} from "./resolution.ts";

/** What one wallet holds and has done, across all markets. */

export type Position = {
  market: Market;
  outcome: number;
  amount: bigint;
  state: "open" | "awaiting" | "redeemable" | "lost";
  /** What was paid for the shares; null if it can't be worked out. */
  cost: bigint | null;
  /** What they are worth now: see `valueOf`. */
  value: bigint;
  /** The market's price of the outcome, as a fraction of 1. */
  chance: number;
  /** Set once the answer can't change. */
  settled: { answer: Answer; steps: Step[] } | null;
};

export function toPosition(
  market: Market,
  outcome: number,
  amount: bigint,
  wallet: string,
  resolution: Resolution | undefined,
  history: LoadedHistory,
  now: number,
): Position {
  const phase = phaseOf(market, resolution, now);
  const settled = settledAnswer(market, resolution, phase);
  const paid =
    settled &&
    payout(market.quantities.length, settled.answer, outcome, amount);
  const price = prices(market.quantities, market.liquidity)[outcome];
  return {
    market,
    outcome,
    amount,
    state:
      paid !== null
        ? paid > 0n
          ? "redeemable"
          : "lost"
        : phase === "trading"
          ? "open"
          : "awaiting",
    cost: history
      ? costBasis(history, wallet, outcome, amount)
      : null,
    value: paid ?? valueOf(market, outcome, amount, price, phase === "trading"),
    chance: toChance(price),
    settled,
  };
}

/**
 * While trading, what selling everything would really pay: less than shares
 * times price, because selling moves the price and costs a fee. Once trading
 * stops nothing can be sold, so it is an estimate at the last price.
 */
function valueOf(
  market: Market,
  outcome: number,
  amount: bigint,
  price: bigint,
  trading: boolean,
): bigint {
  // The balance can be newer than the market for a moment after a trade.
  return trading && amount <= market.quantities[outcome]
    ? quoteSell(market, outcome, amount).total
    : (amount * price) / 10n ** 18n;
}

export const sum = (values: readonly bigint[]) =>
  values.reduce((a, b) => a + b, 0n);

/**
 * Profit over every market, sold and redeemed shares included, and as a share
 * of everything ever spent on buying. Null if it can't be known, or before the
 * first purchase.
 */
export function allTimeProfit(
  positions: readonly Position[],
  histories: readonly LoadedHistory[],
  wallet: string,
): { profit: bigint; ratio: number } | null {
  if (
    histories.some((history) => !history || history.truncated) ||
    positions.some(({ cost }) => cost === null)
  ) {
    return null;
  }
  const trades = histories
    .flatMap((history) => history!.trades)
    .filter(({ trader }) => trader === wallet);
  const redeemed = histories
    .flatMap((history) => history!.events)
    .filter(({ kind, actor }) => kind === "redeemed" && actor === wallet);
  const spent = sum(trades.filter(({ isBuy }) => isBuy).map(netCost));
  if (spent === 0n) return null;
  const profit =
    sum(positions.map(({ value }) => value)) +
    sum(redeemed.map(({ payout }) => payout!)) -
    sum(trades.map(netCost));
  return { profit, ratio: Number(profit) / Number(spent) };
}

export type Activity = {
  key: string;
  kind: "bought" | "sold" | "redeemed" | "proposed" | "disputed";
  market: Market;
  outcome: number | null;
  /** Shares, except for bonds. */
  amount: bigint | null;
  /** Into the wallet, or out of it when negative. */
  money: bigint;
  time: number;
  signature: string;
};

/** Everything a wallet did, newest first. */
export function activityOf(
  markets: readonly Market[],
  histories: Readonly<Record<string, LoadedHistory>>,
  wallet: string,
): Activity[] {
  return markets
    .flatMap((market) => {
      const history = histories[market.address];
      const trades = (history?.trades ?? [])
        .filter(({ trader }) => trader === wallet)
        .map(
          (trade): Omit<Activity, "key"> => ({
            kind: trade.isBuy ? "bought" : "sold",
            market,
            outcome: trade.outcome,
            amount: trade.amount,
            money: -netCost(trade),
            time: trade.time,
            signature: trade.signature,
          }),
        );
      const events = (history?.events ?? []).flatMap(
        ({ kind, actor, answer, amount, payout, time, signature }) => {
          if (
            actor !== wallet ||
            (kind !== "redeemed" && kind !== "proposed" && kind !== "disputed")
          ) {
            return [];
          }
          const redeemed = kind === "redeemed";
          return [
            {
              kind,
              market,
              outcome: typeof answer === "number" ? answer : null,
              amount: redeemed ? amount! : null,
              money: redeemed ? payout! : -amount!,
              time,
              signature,
            },
          ];
        },
      );
      return [...trades, ...events];
    })
    .map((item, index) => ({ ...item, key: `${item.signature}-${index}` }))
    .sort((a, b) => b.time - a.time);
}
