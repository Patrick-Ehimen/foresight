"use client";

import { Transaction } from "@solana/web3.js";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";

import { useCollateralBalance } from "@/hooks/useBalances";
import { ExplainedError, useSend } from "@/hooks/useSend";
import { FAUCET_AMOUNT, FAUCET_BELOW } from "@/lib/faucet";
import { formatTokens } from "@/lib/format";

import { CloseButton, Dialog } from "./Dialog";
import { NetworkHint } from "./NetworkHint";
import { Row } from "./TradeForm";

const FaucetContext = createContext<() => void>(() => {});

/** Opens the "Get test USDC" dialog, or null if this wallet can't claim. */
export function useFaucet(): (() => void) | null {
  const open = useContext(FaucetContext);
  const balance = useCollateralBalance();
  return balance !== undefined && balance < FAUCET_BELOW ? open : null;
}

const amount = formatTokens(FAUCET_AMOUNT);

const messages = {
  unknown: {
    title: "Couldn’t get test USDC",
    detail: "Your balance didn’t change, so you can try again.",
  },
};

export function FaucetProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { stage, send } = useSend();
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  async function claim() {
    await send({
      async prepare(wallet) {
        const response = await fetch("/api/faucet", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ wallet: wallet.toBase58() }),
        });
        const body = await response.json();
        if (!response.ok) throw new ExplainedError(body.error);
        return {
          transaction: Transaction.from(
            Uint8Array.from(atob(body.transaction), (c) => c.charCodeAt(0)),
          ),
          lastValidBlockHeight: body.lastValidBlockHeight,
        };
      },
      pending: `Getting ${amount} test USDC`,
      success: {
        title: `You got ${amount} test USDC`,
        detail: "You’re ready to trade",
      },
      messages,
    });
    close();
  }

  return (
    <FaucetContext value={show}>
      {children}
      <Dialog
        open={open}
        onClose={close}
        labelledBy="faucet-title"
        className="m-auto w-[420px] max-w-[calc(100vw-28px)] rounded-3xl p-5 shadow-[0_24px_64px_rgb(22_24_33/0.22)] md:p-7"
      >
        <div className="grid gap-[22px]">
          <div>
            <div className="flex items-center justify-between">
              <h2
                id="faucet-title"
                className="text-[21px] font-[650] tracking-[-0.02em]"
              >
                Get test USDC
              </h2>
              <CloseButton onClick={close} />
            </div>
            <p className="mt-2 text-sm text-slate">
              A devnet token for trying Foresight. It has no real value.
            </p>
          </div>

          <div className="rounded-2xl bg-yes-soft px-[18px] py-4 text-yes-ink">
            <span className="mb-1.5 block text-[13px] text-slate">You get</span>
            <span className="num block text-[40px]">{amount}</span>
            <small className="mt-1.5 block text-sm font-semibold">
              test USDC
            </small>
          </div>

          <dl className="grid gap-[11px] text-sm">
            <Row label="Network fee">0.00001 devnet SOL</Row>
            <Row label="Account deposit, first time only">
              About 0.002 devnet SOL
            </Row>
          </dl>

          {stage === "idle" ? (
            <button
              className="btn btn-yes-solid !h-[54px] !text-base"
              onClick={claim}
            >
              Confirm in wallet
            </button>
          ) : (
            <button
              disabled
              className={`btn !h-[54px] !text-base ${stage === "signing" ? "btn-yes" : "btn-primary"}`}
            >
              <span className="spin" />
              {stage === "signing"
                ? "Approve in your wallet"
                : `Getting ${amount} test USDC`}
            </button>
          )}
          {stage === "signing" && <NetworkHint />}
          <p className="-mt-2 text-center text-[12.5px] text-slate">
            No devnet SOL?{" "}
            <a
              href="https://faucet.solana.com"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-yes"
            >
              Get some free
            </a>
            , then come back.
          </p>
        </div>
      </Dialog>
    </FaucetContext>
  );
}
