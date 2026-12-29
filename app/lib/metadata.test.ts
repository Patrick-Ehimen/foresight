import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { encodeMetadata, memoText, toHex, verifyMetadata } from "./metadata.ts";

const directory = new URL("../public/markets/", import.meta.url);

test("every published question matches the hash it is named after", async () => {
  const files = readdirSync(directory);
  assert.ok(files.length > 0);
  for (const file of files) {
    const bytes = readFileSync(new URL(file, directory));
    const count = JSON.parse(bytes.toString()).outcomes.length;
    const hash = file.replace(".json", "");
    assert.ok(await verifyMetadata(bytes, hash, count), file);

    // Same question, but the market has a different number of outcomes.
    assert.equal(await verifyMetadata(bytes, hash, count + 1), null);
    // One changed byte.
    bytes[bytes.length - 3] ^= 1;
    assert.equal(await verifyMetadata(bytes, hash, count), null);
  }
});

test("text put in a memo can be read back and verified", async () => {
  const metadata = {
    question: "Will “it” cost 5€?",
    description: "[1] Yes if so.",
    category: "Crypto",
    outcomes: ["Yes", "No"],
    source: "A shop",
  };
  const bytes = encodeMetadata(metadata);
  const hash = toHex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  );
  const memo = `[${bytes.length}] ${new TextDecoder().decode(bytes)}`;
  const read = new TextEncoder().encode(memoText(memo));
  assert.deepEqual(await verifyMetadata(read, hash, 2), metadata);
});

test("the app encodes text exactly as the seed script does", () => {
  for (const file of readdirSync(directory)) {
    const bytes = readFileSync(new URL(file, directory));
    const encoded = encodeMetadata(JSON.parse(bytes.toString()));
    assert.equal(Buffer.from(encoded).toString(), bytes.toString());
  }
});
