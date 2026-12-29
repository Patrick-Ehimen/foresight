import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatUsd,
  formatUsdCompact,
  formatWindow,
  parseTokens,
  toInput,
  toPercents,
} from "./format.ts";

test("parses typed amounts exactly", () => {
  const cases: [string, bigint | null][] = [
    ["100", 100_000_000n],
    ["1,240.5", 1_240_500_000n],
    [".000001", 1n],
    ["5.", 5_000_000n],
    ["", null],
    [".", null],
    ["-1", null],
    ["1e3", null],
    // More decimals than the token has.
    ["0.0000001", null],
    ["9999999999999", null],
  ];
  for (const [text, expected] of cases) {
    assert.equal(parseTokens(text), expected, text);
  }
});

test("an amount survives a round trip through the input", () => {
  for (const amount of [0n, 1n, 100_000_000n, 1_240_500_000n, 123_456_789n]) {
    assert.equal(parseTokens(toInput(amount)), amount);
  }
  assert.equal(toInput(100_000_000n), "100");
});

test("formats money", () => {
  assert.equal(formatUsd(-5_400_000n), "−$5.40");
  assert.equal(formatUsdCompact(693_147_181n), "$693.15");
  assert.equal(formatUsdCompact(1_240_000_000_000n), "$1.24M");
});

test("both sides of a binary market add up to 100", () => {
  assert.deepEqual(toPercents([645n * 10n ** 15n, 355n * 10n ** 15n]), [65, 35]);
});

test("names lengths of time", () => {
  assert.equal(formatWindow(300), "5 minutes");
  assert.equal(formatWindow(172_800), "48 hours");
  assert.equal(formatWindow(604_800), "7 days");
  assert.equal(formatWindow(60), "1 minute");
});
