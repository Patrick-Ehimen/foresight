import { Program } from "@anchor-lang/core";
import { type Connection, PublicKey } from "@solana/web3.js";

import type { Foresight } from "@/idl/foresight";
import idl from "@/idl/foresight.json";

export type ForesightProgram = Program<Foresight>;

export const PROGRAM_ID = new PublicKey(idl.address);

/** For reading accounts and building instructions. Wallets sign separately. */
export function createProgram(connection: Connection): ForesightProgram {
  return new Program<Foresight>(idl as Foresight, { connection });
}
