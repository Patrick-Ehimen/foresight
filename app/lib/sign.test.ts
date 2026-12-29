import assert from "node:assert/strict";
import { test } from "node:test";

import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";

import { chainOf, signOnChain } from "./sign.ts";

const owner = Keypair.generate();
const transaction = new Transaction({
  feePayer: owner.publicKey,
  blockhash: Keypair.generate().publicKey.toBase58(),
  lastValidBlockHeight: 1,
}).add(
  SystemProgram.transfer({
    fromPubkey: owner.publicKey,
    toPubkey: owner.publicKey,
    lamports: 1,
  }),
);

test("tells the wallet which network the transaction is for", async () => {
  const chains: string[] = [];
  const adapter = {
    wallet: {
      accounts: [
        { address: owner.publicKey.toBase58(), chains: ["solana:devnet"] },
      ],
      features: {
        "solana:signTransaction": {
          async signTransaction(input: {
            chain: string;
            transaction: Uint8Array;
          }) {
            chains.push(input.chain);
            const signed = Transaction.from(input.transaction);
            signed.sign(owner);
            return [{ signedTransaction: signed.serialize() }];
          },
        },
      },
    },
  };
  const chain = chainOf("https://api.devnet.solana.com");
  const signed = await signOnChain(adapter, owner.publicKey, chain, transaction);
  assert.deepEqual(chains, ["solana:devnet"]);
  assert.ok(signed?.verifySignatures());
  // An account without that network is left to the adapter.
  assert.equal(
    await signOnChain(adapter, owner.publicKey, "solana:localnet", transaction),
    null,
  );
});

test("other kinds of wallet are left to the adapter", async () => {
  assert.equal(
    await signOnChain({}, owner.publicKey, "solana:devnet", transaction),
    null,
  );
});
