import assert from "node:assert/strict";
import { test } from "node:test";

import type { History } from "./history.ts";
import type { Market, MarketStatus } from "./markets.ts";
import { activityOf, allTimeProfit, toPosition } from "./portfolio.ts";
import type { Answer, Resolution } from "./resolution.ts";

const USDC = 1_000_000n;
const market = (status: MarketStatus, answer: Answer | null = null) =>
  ({
    address: "m",
    status,
    answer,
    closeTime: 100,
    quantities: [50n * USDC, 20n * USDC],
    liquidity: 500n * USDC,
    feeBps: 100,
  }) as unknown as Market;
const trade = (isBuy: boolean, amount: bigint, collateral: bigint) => ({
  signature: isBuy ? "buy" : "sell",
  market: "m",
  trader: "me",
  outcome: 0,
  isBuy,
  amount: amount * USDC,
  collateral: collateral * USDC,
  fee: USDC,
  prices: [],
  time: isBuy ? 10 : 20,
});
const history: History = {
  trades: [
    trade(true, 60n, 29n),
    trade(false, 10n, 6n),
    { ...trade(true, 20n, 9n), trader: "other", outcome: 1 },
  ],
  events: [],
  createdAt: 1,
  truncated: false,
};
const proposed = (outcome: number): Resolution => ({
  proposal: { proposer: "p", outcome, proposedAt: 100, deadline: 200 },
  dispute: null,
});
const position = (
  of: Market,
  now: number,
  resolution?: Resolution,
  outcome = 0,
) => toPosition(of, outcome, 50n * USDC, "me", resolution, history, now);

test("sorts positions by what can be done with them", () => {
  assert.equal(position(market("open"), 99).state, "open");
  assert.equal(position(market("open"), 100).state, "awaiting");
  assert.equal(position(market("proposed"), 199, proposed(0)).state, "awaiting");
  assert.equal(
    position(market("proposed"), 200, proposed(0)).state,
    "redeemable",
  );
  assert.equal(position(market("proposed"), 200, proposed(1)).state, "lost");
  assert.equal(position(market("resolved", 0), 300).state, "redeemable");
  assert.equal(position(market("resolved", 1), 300).state, "lost");
  // Its proposal hasn't loaded, so nothing can be promised yet.
  assert.equal(position(market("proposed"), 300).state, "awaiting");
});

test("values shares by what they would really bring in", () => {
  const open = position(market("open"), 0);
  const awaiting = position(market("closed"), 200);
  assert.ok(open.value < awaiting.value);
  assert.equal(position(market("resolved", 0), 300).value, 50n * USDC);
  assert.equal(position(market("cancelled", "invalid"), 300).value, 25n * USDC);
  // Paid 30 for 60 and sold 10 of them, so 50 cost 25.
  assert.equal(open.cost, 25n * USDC);
});

test("all-time profit counts sales and redemptions", () => {
  const won = position(market("resolved", 0), 300);
  // 50 in value, plus 5 from selling, minus 30 spent.
  assert.deepEqual(allTimeProfit([won], [history], "me"), {
    profit: 25n * USDC,
    ratio: 25 / 30,
  });
  const redeemed: History = {
    ...history,
    events: [
      {
        kind: "redeemed",
        signature: "r",
        time: 400,
        actor: "me",
        answer: 0,
        amount: 50n * USDC,
        payout: 50n * USDC,
      },
    ],
  };
  assert.equal(allTimeProfit([], [redeemed], "me")?.profit, 25n * USDC);
  assert.equal(allTimeProfit([won], [undefined], "me"), null);
  assert.equal(allTimeProfit([], [history], "nobody"), null);

  assert.deepEqual(
    activityOf([market("resolved", 0)], { m: redeemed }, "me").map(
      ({ kind, money }) => [kind, money / USDC],
    ),
    [
      ["redeemed", 50n],
      ["sold", 5n],
      ["bought", -30n],
    ],
  );
});
