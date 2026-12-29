"use client";

import Link from "next/link";
import { useState } from "react";

import { useAct } from "@/hooks/useAct";
import { useCollateralBalance } from "@/hooks/useBalances";
import { redeemInstructions } from "@/lib/actions";
import { RPC_URL } from "@/lib/deployment";
import {
  formatShares,
  formatTokens,
  formatUsd,
  shortAddress,
} from "@/lib/format";
import type { Market } from "@/lib/markets";
import type { Answer, Step } from "@/lib/resolution";
import { explorerUrl } from "@/lib/trade";

import { useAppState } from "./AppState";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { answerName } from "./Outcome";
import { Skeleton } from "./Skeleton";
import { Row } from "./TradeForm";

/** Shares to redeem, as they were when the dialog opened. */
export type Claim = {
  market: Market;
  outcome: number;
  amount: bigint;
  payout: bigint;
  answer: Answer;
  steps: Step[];
};

export function RedeemDialog({
  claim,
  onClose,
}: {
  claim: Claim | null;
  onClose: () => void;
}) {
  const { resolutions } = useAppState();
  const { stage, act } = useAct();
  const [done, setDone] = useState<{ claim: Claim; signature: string }>();

  if (done) return <Redeemed {...done} onClose={() => setDone(undefined)} />;
  if (!claim) return null;

  const { market, outcome, amount, payout, answer, steps } = claim;
  const shares = `${formatShares(amount)} ${answerName(market, outcome)} shares`;

  async function redeem() {
    const signature = await act({
      market: market.address,
      build: (context) =>
        redeemInstructions(
          context,
          market,
          resolutions[market.address],
          steps,
          outcome,
          amount,
        ),
      pending: `Redeeming ${shares}`,
      success: {
        title: `Redeemed ${shares}`,
        detail: `Received ${formatTokens(payout)} USDC`,
      },
      messages: {
        unknown: {
          title: "Couldn’t redeem",
          detail: "Your shares are still in your wallet, so you can try again.",
        },
      },
    });
    onClose();
    if (signature) setDone({ claim: claim!, signature });
  }

  return (
    <ConfirmDialog
      open
      title={`Redeem ${formatUsd(payout)}`}
      subtitle={market.metadata.question}
      note={
        steps.length > 0 &&
        "The result can no longer change, but nobody has recorded it yet. This transaction records it and redeems your shares."
      }
      confirm="Confirm in wallet"
      busy="Redeeming your shares"
      stage={stage}
      onClose={onClose}
      onConfirm={redeem}
    >
      <Row label="Final answer">{answerName(market, answer)}</Row>
      <Row label="Shares burned">{shares}</Row>
      <Row label="Each share pays">
        {answer === "invalid"
          ? `$1.00 ÷ ${market.quantities.length}`
          : "$1.00"}
      </Row>
      <Row label="You receive">
        <span className="text-ok">{formatTokens(payout)} USDC</span>
      </Row>
      <Row label="Network fee">0.000005 SOL</Row>
    </ConfirmDialog>
  );
}

function Redeemed({
  claim: { market, outcome, amount, payout, answer },
  signature,
  onClose,
}: {
  claim: Claim;
  signature: string;
  onClose: () => void;
}) {
  const balance = useCollateralBalance();
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy="redeemed-title"
      className="m-auto w-[440px] max-w-[calc(100vw-28px)] rounded-3xl px-5 pt-10 pb-5 shadow-[0_24px_64px_rgb(22_24_33/0.22)] md:px-7 md:pb-7"
    >
      <div className="grid justify-items-center text-center">
        <span className="mb-6 grid size-[84px] place-items-center rounded-full bg-ok-soft">
          <span className="grid size-14 place-items-center rounded-full bg-ok text-white">
            <Icon name="check" size={28} weight={3} />
          </span>
        </span>
        <h2 id="redeemed-title" className="text-[15px] text-slate">
          You redeemed
          <span className="num mt-1.5 mb-2.5 block text-[72px] text-ink">
            {formatUsd(payout)}
          </span>
        </h2>
        <p className="max-w-[30ch] text-[15px] text-slate">
          {formatTokens(payout)} USDC is now in your wallet. Your{" "}
          {formatShares(amount)} {answerName(market, outcome)} shares were
          burned.
        </p>
      </div>
      <dl className="mt-6 grid gap-[11px] rounded-[18px] border border-line px-[18px] py-4 text-sm">
        <div className="flex justify-between gap-6">
          <dt className="text-slate">Market</dt>
          <dd className="text-right font-semibold">
            {market.metadata.question}
          </dd>
        </div>
        <Row label="Final answer">{answerName(market, answer)}</Row>
        <Row label="Wallet balance">
          {balance === undefined ? (
            <Skeleton className="h-4 w-24" />
          ) : (
            `${formatTokens(balance)} USDC`
          )}
        </Row>
        <Row label="Transaction">
          <a
            href={explorerUrl(signature, RPC_URL)}
            target="_blank"
            rel="noreferrer"
            className="text-yes-ink"
          >
            {shortAddress(signature)}
          </a>
        </Row>
      </dl>
      <div className="mt-5 grid gap-2.5">
        <Link
          href="/portfolio"
          className="btn btn-primary !h-[54px] !text-base"
          onClick={onClose}
        >
          Back to portfolio
        </Link>
        <Link href="/" className="btn btn-ghost !h-[54px] !text-base">
          Find another market
        </Link>
      </div>
    </Dialog>
  );
}
