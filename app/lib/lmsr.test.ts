import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  buyCost,
  poolValue,
  prices,
  quoteBudget,
  quoteBuy,
  quoteSell,
  requiredDeposit,
  sellProceeds,
  tradeFee,
} from "./lmsr.ts";

type Vector = {
  quantities: string[];
  liquidity: string;
  outcome: number;
  amount: string;
  buyCost: string;
  buyFee: string;
  sellProceeds: string | null;
  prices: string[];
  deposit: string;
};

/** Written by the Rust test `test_quote_vectors`. */
const vectors: Vector[] = JSON.parse(
  readFileSync(new URL("./lmsr.vectors.json", import.meta.url), "utf8"),
);

test("matches the program exactly", () => {
  assert.ok(vectors.length > 0);
  for (const vector of vectors) {
    const quantities = vector.quantities.map(BigInt);
    const liquidity = BigInt(vector.liquidity);
    const amount = BigInt(vector.amount);
    const { outcome } = vector;

    const cost = buyCost(quantities, liquidity, outcome, amount);
    assert.equal(cost, BigInt(vector.buyCost));
    assert.equal(tradeFee(cost, 100), BigInt(vector.buyFee));
    assert.deepEqual(prices(quantities, liquidity), vector.prices.map(BigInt));
    assert.equal(
      requiredDeposit(liquidity, quantities.length),
      BigInt(vector.deposit),
    );
    const value = poolValue(quantities, liquidity);
    assert.ok(value >= quantities.reduce((a, b) => (a > b ? a : b)));
    const sell = () => sellProceeds(quantities, liquidity, outcome, amount);
    if (vector.sellProceeds === null) assert.throws(sell, RangeError);
    else assert.equal(sell(), BigInt(vector.sellProceeds));
  }
});

test("a budget buys the most tokens it can", () => {
  for (const vector of vectors) {
    const pool = {
      quantities: vector.quantities.map(BigInt),
      liquidity: BigInt(vector.liquidity),
      feeBps: 100,
    };
    for (const budget of [1_000_000n, 123_456_789n]) {
      const quote = quoteBudget(pool, vector.outcome, budget);
      assert.ok(quote && quote.total <= budget);
      const more = quoteBuy(pool, vector.outcome, quote.amount + 1n);
      assert.ok(more.total > budget);
    }
  }
});

test("rejects trades that make no sense", () => {
  const pool = { quantities: [5n, 0n], liquidity: 10_000_000n, feeBps: 100 };
  assert.equal(quoteBudget(pool, 0, 0n), null);
  assert.throws(() => quoteBuy(pool, 0, 0n), RangeError);
  assert.throws(() => quoteBuy(pool, 2, 1n), RangeError);
  assert.throws(() => quoteBuy(pool, 0, 1n << 64n), RangeError);
  assert.throws(() => quoteSell(pool, 1, 1n), RangeError);
});
