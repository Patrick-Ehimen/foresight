"use client";

import type { SendStage } from "@/hooks/useSend";
import {
  formatAveragePrice,
  formatShares,
  formatTokens,
  formatUsd,
} from "@/lib/format";
import type { Market } from "@/lib/markets";
import type { Order } from "@/lib/order";
import { DEADLINE_SECONDS } from "@/lib/trade";

import { CloseButton, Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { NetworkHint } from "./NetworkHint";
import { Row } from "./TradeForm";

/** Everything a trade does, before the wallet asks to sign it. */
export function ReviewDialog({
  market,
  order,
  newAccount,
  stage,
  onClose,
  onConfirm,
}: {
  market: Market;
  order: Order | null;
  /** The trade also creates the account that holds the shares. */
  newAccount: boolean;
  stage: SendStage;
  onClose: () => void;
  onConfirm: (order: Order) => void;
}) {
  return (
    <Dialog
      open={order !== null}
      // Closing can't stop a trade the wallet already has.
      onClose={onClose}
      labelledBy="review-title"
      className="m-auto w-[480px] max-w-[calc(100vw-28px)] rounded-3xl p-5 shadow-[0_24px_64px_rgb(22_24_33/0.22)] md:p-7"
    >
      {order && (
        <Review
          market={market}
          order={order}
          newAccount={newAccount}
          stage={stage}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    </Dialog>
  );
}

function Review({
  market,
  order,
  newAccount,
  stage,
  onClose,
  onConfirm,
}: Omit<Parameters<typeof ReviewDialog>[0], "order"> & { order: Order }) {
  const { outcomes, question } = market.metadata;
  const name = outcomes[order.outcome];
  const buying = order.side === "buy";
  const shares = formatShares(order.amount);
  const money = formatTokens(order.total);
  const limitPrice = formatAveragePrice(order.limit, order.amount);

  return (
    <div className="grid gap-[22px]">
      <div>
        <div className="flex items-center justify-between">
          <h2
            id="review-title"
            className="text-[21px] font-[650] tracking-[-0.02em]"
          >
            Review your trade
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        <p className="mt-2 text-sm text-slate">{question}</p>
      </div>

      <div className="grid grid-cols-[1fr_36px_1fr] items-center gap-2">
        <Leg
          label={buying ? "You pay" : "You sell"}
          amount={buying ? money : shares}
          unit={buying ? "USDC" : `${name} shares`}
        />
        <span className="grid size-9 place-items-center rounded-full border border-line">
          <Icon name="right" weight={2.2} />
        </span>
        <Leg
          highlighted
          label="You get"
          amount={buying ? shares : money}
          unit={buying ? `${name} shares` : "USDC"}
        />
      </div>

      <dl className="grid gap-[11px] text-sm">
        <Row label="Average price, with fee">
          {formatAveragePrice(order.total, order.amount)} per share
        </Row>
        <Row label={`Trading fee (${market.feeBps / 100}%)`}>
          {formatUsd(order.fee)}
        </Row>
        {buying && (
          <>
            <Row label={`If ${name} wins`}>
              <span className="text-ok">You get {formatUsd(order.amount)}</span>
            </Row>
            <Row
              label={
                outcomes.length === 2
                  ? `If ${outcomes[1 - order.outcome]} wins`
                  : "If another outcome wins"
              }
            >
              You get $0.00
            </Row>
          </>
        )}
        <Row label="Network fee">0.000005 SOL</Row>
        {newAccount && (
          <Row label="One-time account deposit">A little SOL</Row>
        )}
      </dl>

      <div className="grid grid-cols-[20px_1fr] gap-3 rounded-[14px] border border-line px-4 py-3.5 text-[13.5px] text-body">
        <Icon name="shieldCheck" size={20} className="text-yes" />
        <span>
          <b className="font-bold text-ink">
            {buying
              ? `You won’t pay more than ${limitPrice} a share, or ${formatTokens(order.limit)} USDC in total.`
              : `You won’t get less than ${limitPrice} a share, or ${formatTokens(order.limit)} USDC in total.`}
          </b>{" "}
          If the price moves past that, or the trade isn’t confirmed within{" "}
          {DEADLINE_SECONDS} seconds, it’s cancelled and you keep your{" "}
          {buying ? "USDC" : "shares"}.
        </span>
      </div>

      {stage === "idle" ? (
        <div className="grid grid-cols-[1fr_2fr] gap-2.5">
          <button
            className="btn btn-ghost !h-[54px] !text-base"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="btn btn-yes-solid !h-[54px] !text-base"
            onClick={() => onConfirm(order)}
          >
            Confirm in wallet
          </button>
        </div>
      ) : (
        <button
          disabled
          className={`btn !h-[54px] !text-base ${stage === "signing" ? "btn-yes" : "btn-primary"}`}
        >
          <span className="spin" />
          {stage === "signing"
            ? "Approve in your wallet"
            : `${buying ? "Buying" : "Selling"} ${shares} ${name} shares`}
        </button>
      )}
      {stage === "signing" && <NetworkHint />}
      <p className="-mt-2 text-center text-[12.5px] text-slate">
        Your wallet will ask you to approve one transaction.
      </p>
    </div>
  );
}

function Leg({
  label,
  amount,
  unit,
  highlighted = false,
}: {
  label: string;
  amount: string;
  unit: string;
  highlighted?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-2xl px-[18px] py-4 ${highlighted ? "bg-yes-soft text-yes-ink" : "bg-fog"}`}
    >
      <span className="mb-1.5 block text-[13px] text-slate">{label}</span>
      <span
        className={`num block truncate ${amount.length > 8 ? "text-[30px]" : "text-[40px]"}`}
      >
        {amount}
      </span>
      <small
        className={`mt-1.5 block text-sm font-semibold ${highlighted ? "" : "text-slate"}`}
      >
        {unit}
      </small>
    </div>
  );
}
