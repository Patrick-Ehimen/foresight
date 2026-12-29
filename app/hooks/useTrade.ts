"use client";

import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";

import { formatShares, formatTokens } from "@/lib/format";
import type { Market } from "@/lib/markets";
import type { Order } from "@/lib/order";
import { tradeInstructions } from "@/lib/trade";

import { useProgram } from "./useProgram";
import { useSend } from "./useSend";

const messages = {
  declined: {
    title: "You declined the transaction",
    detail: "Nothing was sent. Your trade is still filled in.",
  },
  unknown: {
    title: "The trade failed",
    detail: "Your trade is still filled in, so you can try again.",
  },
};

export function useTrade(market: Market) {
  const program = useProgram();
  const { connection } = useConnection();
  const { stage, send } = useSend();

  /** Resolves to the signature, or null if the trade didn’t go through. */
  function trade(order: Order): Promise<string | null> {
    const shares = `${formatShares(order.amount)} ${market.metadata.outcomes[order.outcome]} shares`;
    const buying = order.side === "buy";
    return send({
      async prepare(wallet) {
        const [instructions, blockhash] = await Promise.all([
          tradeInstructions(
            program,
            new PublicKey(market.address),
            wallet,
            order,
          ),
          connection.getLatestBlockhash("confirmed"),
        ]);
        return {
          transaction: new Transaction({ feePayer: wallet, ...blockhash }).add(
            ...instructions,
          ),
          lastValidBlockHeight: blockhash.lastValidBlockHeight,
        };
      },
      pending: `${buying ? "Buying" : "Selling"} ${shares}`,
      success: {
        title: `${buying ? "Bought" : "Sold"} ${shares}`,
        detail: `${buying ? "Paid" : "Received"} ${formatTokens(order.total)} USDC`,
      },
      messages,
    });
  }

  return { stage, trade };
}
