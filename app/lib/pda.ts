import { PublicKey } from "@solana/web3.js";

import { PROGRAM_ID } from "./program";

/** Addresses the program derives. Seeds are in the program's `constants.rs`. */

const seed = (text: string) => new TextEncoder().encode(text);

const derive = (...seeds: Uint8Array[]) =>
  PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];

export const configAddress = () => derive(seed("config"));

export function marketAddress(creator: PublicKey, marketId: bigint) {
  const id = new Uint8Array(8);
  new DataView(id.buffer).setBigUint64(0, marketId, true);
  return derive(seed("market"), creator.toBytes(), id);
}

export const vaultAddress = (market: PublicKey) =>
  derive(seed("vault"), market.toBytes());

export const outcomeMintAddress = (market: PublicKey, outcome: number) =>
  derive(seed("outcome"), market.toBytes(), Uint8Array.of(outcome));

export const proposalAddress = (market: PublicKey) =>
  derive(seed("proposal"), market.toBytes());

export const disputeAddress = (market: PublicKey) =>
  derive(seed("dispute"), market.toBytes());

export const bondVaultAddress = (market: PublicKey) =>
  derive(seed("bond_vault"), market.toBytes());
