import { toChance } from "./format.ts";
import type { LoadedHistory } from "./history.ts";
import { prices } from "./lmsr.ts";
import type { Market } from "./markets.ts";
import { priceAt } from "./position.ts";

const DAY = 86_400;

const chanceNow = (market: Market, outcome: number) =>
  toChance(prices(market.quantities, market.liquidity)[outcome]);

/** Every market opens with equal prices. */
const openingChance = (market: Market) => 1 / market.quantities.length;

/**
 * The price at the start of a period, then after each trade in it. Trades in
 * the same second become one point, or the chart would draw a stray spike.
 */
export function pricePoints(
  market: Market,
  history: LoadedHistory,
  outcome: number,
  now: number,
  seconds = Infinity,
) {
  const trades = history?.trades ?? [];
  const opened = history?.createdAt ?? trades[0]?.time ?? now - DAY;
  const start = Math.max(opened, now - seconds);
  const before = priceAt(trades, outcome, start);
  const points = [
    {
      time: start,
      chance: before === null ? openingChance(market) : toChance(before),
    },
    ...trades
      .filter(({ time }) => time > start)
      .map(({ time, prices }) => ({ time, chance: toChance(prices[outcome]) })),
  ];
  return points.filter(({ time }, index) => time !== points[index + 1]?.time);
}

/**
 * Change in percentage points over the last day. Undefined while loading, and
 * null if it can't be known.
 */
export function changeToday(
  market: Market,
  history: LoadedHistory,
  outcome: number,
  now: number,
): number | null | undefined {
  if (history === undefined || !now) return undefined;
  if (history === null) return null;
  const before = priceAt(history.trades, outcome, now - DAY);
  // Older trades exist but weren't read, so yesterday's price isn't known.
  if (before === null && history.truncated) return null;
  const then = before === null ? openingChance(market) : toChance(before);
  return (chanceNow(market, outcome) - then) * 100;
}
