"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import type { PublicKey, Transaction } from "@solana/web3.js";
import { useState } from "react";

import { useAppState } from "@/components/AppState";
import { useToast } from "@/components/Toasts";
import { RPC_URL } from "@/lib/deployment";
import { chainOf, signOnChain } from "@/lib/sign";
import { classifyFailure, explorerUrl, type TradeFailure } from "@/lib/trade";

export type SendStage = "idle" | "signing" | "sending";

type Message = { title: string; detail: string };

/** A failure already explained in words for the user. */
export class ExplainedError extends Error {}

const failures: Record<TradeFailure, Message> = {
  declined: {
    title: "You declined the transaction",
    detail: "Nothing was sent.",
  },
  slippage: {
    title: "Trade cancelled",
    detail: "The price moved past your limit. Your balance didn’t change.",
  },
  deadline: {
    title: "Trade cancelled",
    detail: "It took over 60 seconds to confirm. Your balance didn’t change.",
  },
  closed: {
    title: "Trading has closed",
    detail: "This market no longer takes trades. Your balance didn’t change.",
  },
  sol: {
    title: "Not enough SOL",
    detail: "You need a little devnet SOL for network fees.",
  },
  treasury: {
    title: "This wallet can’t trade",
    detail: "It collects the protocol’s fees. Connect a different wallet.",
  },
  early: {
    title: "A few seconds too early",
    detail: "Solana’s clock hasn’t reached the deadline yet. Try again shortly.",
  },
  changed: {
    title: "This market has moved on",
    detail: "Someone else acted first. The page now shows where it stands.",
  },
  unconfirmed: {
    title: "Not confirmed yet",
    detail: "Check the transaction before trying again. It may still go through.",
  },
  unknown: {
    title: "The transaction failed",
    detail: "Your balance didn’t change, so you can try again.",
  },
};

/** Signs, sends and confirms a transaction, with a notification per step. */
export function useSend() {
  const { connection } = useConnection();
  const { publicKey, signTransaction, wallet } = useWallet();
  const { onTraded } = useAppState();
  const toast = useToast();
  const [stage, setStage] = useState<SendStage>("idle");

  /** Resolves to the signature, or null if it didn’t go through. */
  async function send({
    prepare,
    pending,
    success,
    messages,
  }: {
    /** Builds the transaction, with its fee payer and blockhash set. */
    prepare: (wallet: PublicKey) => Promise<{
      transaction: Transaction;
      lastValidBlockHeight: number;
    }>;
    pending: string;
    success: Message;
    /** Replaces the usual wording of some failures. */
    messages?: Partial<Record<TradeFailure, Message>>;
  }): Promise<string | null> {
    if (!publicKey || !signTransaction) return null;
    let href: string | undefined;

    try {
      setStage("signing");
      const { transaction, lastValidBlockHeight } = await prepare(publicKey);
      const blockhash = transaction.recentBlockhash!;
      // Signed here but sent over the app's own connection, so a wallet set to
      // another network can't send it there.
      const signed =
        (wallet &&
          (await signOnChain(
            wallet.adapter,
            publicKey,
            chainOf(RPC_URL),
            transaction,
          ))) ??
        (await signTransaction(transaction));

      setStage("sending");
      const signature = await connection.sendRawTransaction(
        signed.serialize(),
        { preflightCommitment: "confirmed" },
      );
      href = explorerUrl(signature, RPC_URL);
      toast({
        kind: "pending",
        title: pending,
        detail: "Waiting for confirmation",
        href,
      });
      const { value } = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
      );
      if (value.err) throw new Error(JSON.stringify(value.err));

      toast({ kind: "success", ...success, href });
      onTraded();
      return signature;
    } catch (error) {
      if (error instanceof ExplainedError) {
        toast({
          kind: "failure",
          title: failures.unknown.title,
          ...messages?.unknown,
          detail: error.message,
        });
        return null;
      }
      const failure = classifyFailure(error);
      if (failure === "unknown") console.error("Transaction failed", error);
      toast({
        kind: failure === "declined" ? "neutral" : "failure",
        ...failures[failure],
        ...messages?.[failure],
        href,
      });
      return null;
    } finally {
      setStage("idle");
    }
  }

  return { stage, send };
}
