import { PRICE_SCALE } from "./lmsr.ts";

/** Display formatting. Everything here rounds; never do math on the results. */

const DECIMALS = 6;
const UNIT = 10n ** BigInt(DECIMALS);

const number = (options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat("en-US", options);
// UTC everywhere, so every visitor sees the time a market's text states.
const date = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });

const twoDecimals = number({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const oneDecimal = number({
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const compact = number({ notation: "compact", maximumSignificantDigits: 3 });
const fullDate = date({ dateStyle: "medium" });
const shortDate = date({ month: "short", day: "numeric" });
const time = date({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const sol = number({ maximumFractionDigits: 4 });

const toNumber = (amount: bigint) => Number(amount) / Number(UNIT);

/** 1,240.50 */
export const formatTokens = (amount: bigint) =>
  twoDecimals.format(toNumber(amount));

/** 152.3 */
export const formatShares = (amount: bigint) =>
  oneDecimal.format(toNumber(amount));

/** $1,240.50, or −$5.40 */
export const formatUsd = (amount: bigint) =>
  `${amount < 0n ? "−" : ""}$${formatTokens(amount < 0n ? -amount : amount)}`;

/** $1.24M from a thousand up, $693.15 below. */
export const formatUsdCompact = (amount: bigint) =>
  amount < 1_000n * UNIT
    ? formatUsd(amount)
    : `$${compact.format(toNumber(amount))}`;

/** A price from `prices()` as a fraction of 1. */
export const toChance = (price: bigint) => Number(price) / Number(PRICE_SCALE);

/** Whole percentages. The two sides of a binary market always add up to 100. */
export function toPercents(prices: readonly bigint[]): number[] {
  const rounded = prices.map((price) => Math.round(toChance(price) * 100));
  return rounded.length === 2 ? [rounded[0], 100 - rounded[0]] : rounded;
}

/** Collateral per share, such as 65.7¢. */
export const formatAveragePrice = (collateral: bigint, shares: bigint) =>
  `${oneDecimal.format((Number(collateral) / Number(shares)) * 100)}¢`;

export const formatCents = (chance: number) =>
  `${oneDecimal.format(chance * 100)}¢`;

export const formatDate = (seconds: number) => fullDate.format(seconds * 1000);
export const formatShortDate = (seconds: number) =>
  shortDate.format(seconds * 1000);
// Browsers join a date and a time differently ("," or "at"), so join them here.
export const formatDateTime = (seconds: number) =>
  `${formatDate(seconds)}, ${time.format(seconds * 1000)} UTC`;

/** Dec 17, 19:00. In UTC, like every other time. */
export const formatShortDateTime = (seconds: number) =>
  `${formatShortDate(seconds)}, ${time.format(seconds * 1000)}`;

/** A length of time a program setting stands for: "48 hours", "5 minutes". */
export function formatWindow(seconds: number): string {
  const [size, unit] = (
    [
      [86_400 * 3, "day"],
      [3_600, "hour"],
      [60, "minute"],
      [1, "second"],
    ] as const
  ).find(([size]) => seconds >= size) ?? [1, "second"];
  const count = Math.round(seconds / (unit === "day" ? 86_400 : size));
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

export const formatSol = (lamports: number) =>
  `${sol.format(lamports / 1e9)} SOL`;

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 1) return `${days} days`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${Math.max(1, minutes)}m`;
}

export const formatTimeLeft = (seconds: number) =>
  seconds > 0 ? `${duration(seconds)} left` : "Closing";

export const formatAgo = (seconds: number) =>
  seconds < 60 ? "just now" : `${duration(seconds)} ago`;

export const shortAddress = (address: string) =>
  `${address.slice(0, 4)}…${address.slice(-4)}`;

/** What someone typed, in base units. Null if it isn't an amount. */
export function parseTokens(text: string): bigint | null {
  const match = /^(\d{0,12})(?:\.(\d{0,6}))?$/.exec(
    text.replaceAll(",", "").trim(),
  );
  if (!match || (!match[1] && !match[2])) return null;
  return (
    BigInt(match[1] || 0) * UNIT +
    BigInt((match[2] ?? "").padEnd(DECIMALS, "0"))
  );
}

/** The exact amount, as someone would type it. */
export function toInput(amount: bigint): string {
  const fraction = (amount % UNIT).toString().padStart(DECIMALS, "0");
  return `${amount / UNIT}.${fraction}`.replace(/\.?0+$/, "");
}
