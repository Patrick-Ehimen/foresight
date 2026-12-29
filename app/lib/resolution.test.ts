import assert from "node:assert/strict";
import { test } from "node:test";

import {
  disputeGain,
  owed,
  payout,
  phaseOf,
  type Resolution,
  settledAnswer,
  showsStatus,
} from "./resolution.ts";

const resolution: Resolution = {
  proposal: { proposer: "p", outcome: 1, proposedAt: 100, deadline: 200 },
  dispute: { disputer: "d", createdAt: 150, rulingDeadline: 900 },
};
const at = (
  status: Parameters<typeof phaseOf>[0]["status"],
  now: number,
  loaded: Resolution | undefined = resolution,
) => phaseOf({ status, closeTime: 50 }, loaded, now);

test("phases change at exactly the second the program changes its rules", () => {
  assert.equal(at("open", 49), "trading");
  assert.equal(at("open", 50), "closed");
  assert.equal(at("proposed", 199), "challenge");
  assert.equal(at("proposed", 200), "undisputed");
  assert.equal(at("disputed", 899), "disputed");
  assert.equal(at("disputed", 900), "expired");
});

test("a phase that depends on a deadline waits for it to load", () => {
  const none = { proposal: null, dispute: null };
  assert.equal(at("proposed", 500, none), undefined);
  assert.equal(at("disputed", 500, none), undefined);
});

test("only answers that can't change are settled", () => {
  const settled = (phase: Parameters<typeof settledAnswer>[2], answer = null) =>
    settledAnswer({ answer }, resolution, phase);
  for (const phase of ["trading", "closed", "challenge", "disputed"] as const) {
    assert.equal(settled(phase), null);
  }
  assert.deepEqual(settled("undisputed"), { answer: 1, steps: ["finalize"] });
  assert.deepEqual(settled("expired"), {
    answer: "invalid",
    steps: ["expire", "cancel"],
  });
  assert.deepEqual(settledAnswer({ answer: 0 }, resolution, "ruled"), {
    answer: 0,
    steps: ["finalize"],
  });
  assert.deepEqual(settledAnswer({ answer: "invalid" }, resolution, "ruled"), {
    answer: "invalid",
    steps: ["cancel"],
  });
  assert.deepEqual(settledAnswer({ answer: 0 }, resolution, "final"), {
    answer: 0,
    steps: [],
  });
});

test("payouts and what the vault owes match the program", () => {
  assert.equal(payout(2, 0, 0, 9n), 9n);
  assert.equal(payout(2, 0, 1, 9n), 0n);
  assert.equal(payout(3, "invalid", 1, 10n), 3n);
  assert.equal(owed([5n, 7n], 1), 7n);
  assert.equal(owed([5n, 8n, 1n], "invalid"), 4n);
  // `winner_takes_both_bonds_minus_the_fee` in dispute.rs: 1,990 of 2,000.
  assert.equal(disputeGain(1_000n, 100), 990n);
});

test("knows when a status's event hasn't been read yet", () => {
  assert.ok(showsStatus([], "open"));
  assert.ok(!showsStatus([], "resolved"));
  const expired = { kind: "expired", signature: "s", time: 1 } as const;
  assert.ok(showsStatus([expired], "settled"));
});
