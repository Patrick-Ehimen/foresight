import assert from "node:assert/strict";
import { test } from "node:test";

import { costBasis, explains, priceAt, type Trade, volume } from "./position.ts";
import type { MarketEvent } from "./resolution.ts";

const trade = (
  time: number,
  trader: string,
  isBuy: boolean,
  amount: bigint,
  collateral: bigint,
): Trade => ({
  signature: `${time}`,
  market: "m",
  trader,
  outcome: 0,
  isBuy,
  amount,
  collateral,
  fee: 1n,
  prices: [BigInt(time), 0n],
  time,
});

const trades = [
  trade(10, "a", true, 100n, 49n),
  trade(20, "b", true, 10n, 7n),
  trade(30, "a", true, 100n, 69n),
  trade(40, "a", false, 50n, 40n),
];
const redeemed = (actor: string, amount: bigint): MarketEvent => ({
  kind: "redeemed",
  signature: "r",
  time: 50,
  actor,
  answer: 0,
  amount,
  payout: amount,
});
const cost = (trader: string, outcome: number, held: bigint) =>
  costBasis({ trades, events: [] }, trader, outcome, held);

test("cost basis averages buys, and sales leave the average alone", () => {
  // Paid 50 + 70 = 120 for 200; selling a quarter leaves 90.
  assert.equal(cost("a", 0, 150n), 90n);
  assert.equal(cost("b", 0, 10n), 8n);
  assert.equal(cost("a", 1, 0n), 0n);
});

test("cost basis is unknown when tokens were transferred", () => {
  assert.equal(cost("a", 0, 151n), null);
  assert.equal(costBasis({ trades: [trade(1, "c", false, 5n, 1n)], events: [] }, "c", 0, 0n), null);
});

test("reads volume, completeness and past prices", () => {
  assert.equal(volume(trades), 165n);
  assert.equal(explains(trades, [], [160n, 0n]), true);
  assert.equal(explains(trades, [], [161n, 0n]), false);
  assert.equal(priceAt(trades, 0, 9), null);
  assert.equal(priceAt(trades, 0, 35), 30n);
});

test("redeemed shares leave the cost and the count", () => {
  const events = [redeemed("a", 100n), redeemed("b", 10n)];
  assert.equal(costBasis({ trades, events }, "a", 0, 50n), 30n);
  assert.equal(costBasis({ trades, events }, "b", 0, 0n), 0n);
  assert.equal(explains(trades, events, [50n, 0n]), true);
  assert.equal(explains(trades, events, [160n, 0n]), false);
});
