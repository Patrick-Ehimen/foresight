import assert from "node:assert/strict";
import { test } from "node:test";

import { claimProblem, FAUCET_AMOUNT, FAUCET_BELOW } from "./faucet.ts";

const fine = { lamports: 10_000_000, balance: null, stock: FAUCET_AMOUNT };

test("a wallet with SOL and little USDC can claim", () => {
  assert.equal(claimProblem(fine), null);
  assert.equal(claimProblem({ ...fine, balance: FAUCET_BELOW - 1n }), null);
});

test("a wallet that has enough can't claim more", () => {
  assert.match(claimProblem({ ...fine, balance: FAUCET_BELOW })!, /already/);
});

test("an empty faucet says so", () => {
  assert.match(claimProblem({ ...fine, stock: FAUCET_AMOUNT - 1n })!, /run out/);
});

test("the first claim needs SOL for the token account too", () => {
  assert.match(claimProblem({ ...fine, lamports: 0 })!, /SOL/);
  assert.match(claimProblem({ ...fine, lamports: 1_000_000 })!, /SOL/);
  assert.equal(
    claimProblem({ ...fine, lamports: 1_000_000, balance: 0n }),
    null,
  );
});
