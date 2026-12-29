"use client";

import { useConnection } from "@solana/wallet-adapter-react";
import { Transaction, type TransactionInstruction } from "@solana/web3.js";

import { useAppState } from "@/components/AppState";
import type { Context } from "@/lib/actions";

import { useProgram } from "./useProgram";
import { ExplainedError, useSend } from "./useSend";

type Send = ReturnType<typeof useSend>["send"];

/** Sends the instructions from `lib/actions.ts`. */
export function useAct() {
  const program = useProgram();
  const { connection } = useConnection();
  const { config, refresh } = useAppState();
  const { stage, send } = useSend();

  /** Resolves to the signature, or null if it didn’t go through. */
  async function act({
    market,
    build,
    ...rest
  }: Omit<Parameters<Send>[0], "prepare"> & {
    /** The address of the market this changes, unless it creates it. */
    market?: string;
    build: (context: Context) => Promise<TransactionInstruction[]>;
  }): Promise<string | null> {
    const signature = await send({
      async prepare(wallet) {
        if (!config) {
          throw new ExplainedError("Still loading. Try again in a moment.");
        }
        const [instructions, blockhash] = await Promise.all([
          build({ program, wallet, ...config }),
          connection.getLatestBlockhash("confirmed"),
        ]);
        return {
          transaction: new Transaction({ feePayer: wallet, ...blockhash }).add(
            ...instructions,
          ),
          lastValidBlockHeight: blockhash.lastValidBlockHeight,
        };
      },
      ...rest,
    });
    // After a failure too: someone else may have changed the market first.
    if (market) void refresh(market);
    return signature;
  }

  return { stage, act };
}
