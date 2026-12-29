import assert from "node:assert/strict";
import { test } from "node:test";

import { pricePoints } from "./chart.ts";
import type { History } from "./history.ts";
import { PRICE_SCALE } from "./lmsr.ts";
import type { Market } from "./markets.ts";

const market = { quantities: [0n, 0n], liquidity: 1n } as unknown as Market;
const trade = (time: number, percent: bigint) => ({
  time,
  prices: [
    (PRICE_SCALE * percent) / 100n,
    (PRICE_SCALE * (100n - percent)) / 100n,
  ],
});
const history = {
  createdAt: 100,
  truncated: false,
  trades: [trade(200, 60n), trade(200, 55n), trade(300, 70n)],
} as unknown as History;

const rounded = (seconds?: number) =>
  pricePoints(market, history, 0, 400, seconds).map(({ time, chance }) => [
    time,
    Math.round(chance * 100),
  ]);

test("starts at equal prices and keeps the last trade of each second", () => {
  assert.deepEqual(rounded(), [
    [100, 50],
    [200, 55],
    [300, 70],
  ]);
});

test("a shorter range starts at the price held at that moment", () => {
  assert.deepEqual(rounded(150), [
    [250, 55],
    [300, 70],
  ]);
});
