import assert from "node:assert/strict";
import { test } from "node:test";

import { bySignature } from "./transactions.ts";

const reply = (signature: string) => ({
  transaction: { signatures: [signature, "cosigner"] },
});

test("replies in any order are filed under their own signature", () => {
  const [a, b, c] = ["a", "b", "c"].map(reply);
  const found = bySignature([c, null, a, b]);
  assert.deepEqual(
    ["a", "b", "c", "missing"].map((signature) => found.get(signature)),
    [a, b, c, undefined],
  );
});
