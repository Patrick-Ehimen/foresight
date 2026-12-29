import assert from "node:assert/strict";
import { test } from "node:test";

import { createOrder } from "./order.ts";

const pool = {
  quantities: [500_000_000n, 0n],
  liquidity: 1_000_000_000n,
  feeBps: 100,
};

test("a buy never costs more than the budget plus slippage", () => {
  const order = createOrder(pool, "buy", 0, 100_000_000n, 100);
  assert.ok(order && order.total <= 100_000_000n);
  assert.ok(order.limit >= order.total && order.limit <= 101_000_000n);
  assert.ok(order.priceImpact > 0);
});

test("a sale's minimum is below the quote by the slippage", () => {
  const order = createOrder(pool, "sell", 0, 100_000_000n, 100);
  assert.ok(order && order.limit < order.total);
  assert.ok(order.limit * 10_000n >= order.total * 9_900n);
});

test("amounts too small to trade give no order", () => {
  assert.equal(createOrder(pool, "buy", 0, 0n, 100), null);
  assert.equal(createOrder(pool, "sell", 0, 1n, 100), null);
});
