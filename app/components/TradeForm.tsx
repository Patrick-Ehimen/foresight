"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { type ChangeEvent, useId, useState } from "react";

import { useCollateralBalance } from "@/hooks/useBalances";
import { useTrade } from "@/hooks/useTrade";
import {
  formatAveragePrice,
  formatCents,
  formatShares,
  formatTokens,
  formatUsd,
  parseTokens,
  toInput,
} from "@/lib/format";
import type { Market } from "@/lib/markets";
import { createOrder, type Order } from "@/lib/order";

import { useFaucet } from "./FaucetDialog";
import { Icon } from "./Icon";
import { marketPercents } from "./MarketCard";
import { ReviewDialog } from "./ReviewDialog";
import { Skeleton } from "./Skeleton";
import { useWalletDialog } from "./WalletDialog";

const USDC = 1_000_000n;
const SLIPPAGES = [50, 100, 200, 500];

export function TradeForm({
  market,
  outcome,
  onOutcome,
  shares,
  initialSide,
  compact = false,
  onDone,
}: {
  market: Market;
  outcome: number;
  onOutcome: (outcome: number) => void;
  /** The wallet's shares by outcome; undefined until known. */
  shares: (bigint | null)[] | undefined;
  initialSide: Order["side"];
  /** The phone sheet: a centered amount, and it closes after a trade. */
  compact?: boolean;
  onDone?: () => void;
}) {
  const { publicKey } = useWallet();
  const openWallets = useWalletDialog();
  const openFaucet = useFaucet();
  const collateral = useCollateralBalance();
  const { stage, trade } = useTrade(market);
  const inputId = useId();

  const [side, setSide] = useState(initialSide);
  const [text, setText] = useState("");
  const [slippageBps, setSlippageBps] = useState(100);
  const [reviewing, setReviewing] = useState<Order | null>(null);

  const buying = side === "buy";
  const percents = marketPercents(market);
  const names = market.metadata.outcomes;
  const name = names[outcome];
  const unit = buying ? "USDC" : "shares";
  const balance = buying ? collateral : shares && (shares[outcome] ?? 0n);

  const typed = parseTokens(text);
  const tooMuch =
    typed !== null && balance !== undefined && typed > balance;
  // More shares than were ever sold can't be quoted, and nobody holds them.
  const quotable = buying || (typed ?? 0n) <= market.quantities[outcome];
  const order =
    typed !== null && quotable
      ? createOrder(market, side, outcome, typed, slippageBps)
      : null;

  const chooseSide = (next: Order["side"]) => {
    setSide(next);
    setText("");
  };
  const quick: [string, bigint][] = buying
    ? [10n, 50n, 100n].map((step) => [
        `+${step}`,
        (typed ?? 0n) + step * USDC,
      ])
    : [25n, 50n, 75n].map((part) => [
        `${part}%`,
        ((balance ?? 0n) * part) / 100n,
      ]);

  const balanceText =
    balance !== undefined ? (
      `${buying ? "Balance" : "You have"} ${formatTokens(balance)} ${unit}`
    ) : publicKey ? (
      <Skeleton className="!inline-block h-3.5 w-32 align-middle" />
    ) : null;
  const input = {
    value: text,
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setText(event.target.value),
    inputMode: "decimal",
    autoComplete: "off",
    placeholder: "0",
    "aria-invalid": tooMuch,
  } as const;

  async function confirm(order: Order) {
    const done = await trade(order);
    // After a failure too: reviewing again starts from a fresh quote.
    setReviewing(null);
    if (!done) return;
    setText("");
    onDone?.();
  }

  const cta = () => {
    if (!publicKey) {
      return (
        <button
          className="btn btn-primary !h-14 w-full !text-[16.5px]"
          onClick={openWallets}
        >
          Connect wallet to trade
        </button>
      );
    }
    const problem = tooMuch
      ? `Not enough ${unit}`
      : text && typed === null
        ? "Enter a valid amount"
        : typed === null || typed === 0n
          ? "Enter an amount"
          : !order
            ? "Amount is too small"
            : null;
    if (problem) {
      return (
        <button className="btn btn-off !h-14 w-full !text-[16.5px]" disabled>
          {problem}
        </button>
      );
    }
    return (
      <button
        className="btn btn-yes-solid !h-14 w-full !text-[16.5px]"
        onClick={() => setReviewing(order)}
      >
        {compact
          ? "Review trade"
          : buying
            ? `Buy ${name} for ${text} USDC`
            : `Sell ${text} ${name}`}
      </button>
    );
  };

  return (
    <div className="grid gap-5">
      <div className="flex gap-1 rounded-[14px] bg-fog p-1">
        {(["buy", "sell"] as const).map((value) => (
          <button
            key={value}
            aria-pressed={side === value}
            onClick={() => chooseSide(value)}
            className="h-11 flex-1 rounded-[10px] text-[14.5px] font-semibold text-slate capitalize aria-pressed:bg-paper aria-pressed:text-ink aria-pressed:shadow-[0_1px_2px_rgb(22_24_33/0.08)]"
          >
            {value}
          </button>
        ))}
      </div>

      <div>
        {!compact && (
          <span className="mb-2 block text-[13.5px] font-semibold">
            Outcome
          </span>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          {names.map((label, index) => (
            <button
              key={index}
              aria-pressed={index === outcome}
              onClick={() => onOutcome(index)}
              className={`flex items-center justify-between gap-2 rounded-[14px] border-[1.5px] border-line px-[18px] font-semibold ${
                names.length > 2 ? "h-12" : "h-14 md:h-16"
              } ${
                names.length === 2 && index === 1
                  ? "text-no-ink aria-pressed:border-no aria-pressed:bg-no-soft aria-pressed:shadow-[0_0_0_3px_rgb(207_59_104/0.12)]"
                  : `${names.length === 2 ? "text-yes-ink" : "aria-pressed:text-yes-ink"} aria-pressed:border-yes aria-pressed:bg-yes-soft aria-pressed:shadow-[0_0_0_3px_rgb(46_75_245/0.12)]`
              }`}
            >
              <span className="truncate">{label}</span>
              <span
                className={`num ${names.length > 2 ? "text-[22px]" : "text-[28px]"}`}
              >
                {percents[index]}¢
              </span>
            </button>
          ))}
        </div>
      </div>

      <div>
        {compact ? (
          <div className="text-center">
            <label className="flex items-baseline justify-center gap-2">
              <span className="sr-only">Amount</span>
              <input
                {...input}
                // As wide as its text, so the amount and unit stay centered.
                style={{ width: `${Math.max(1, text.length) + 0.3}ch` }}
                className={`num max-w-[70%] bg-transparent text-right text-[72px] outline-none placeholder:text-line-strong ${tooMuch ? "text-no" : ""}`}
              />
              <span className="text-[22px] font-semibold text-slate">
                {unit}
              </span>
            </label>
            {balanceText && (
              <span className="mt-1 block text-[13px] text-slate">
                {balanceText}
              </span>
            )}
          </div>
        ) : (
          <>
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor={inputId} className="text-[13.5px] font-semibold">
                Amount
              </label>
              {balanceText && (
                <span className="text-[13px] text-slate">{balanceText}</span>
              )}
            </div>
            <div
              className={`flex h-[72px] items-center justify-between gap-2.5 rounded-[14px] border bg-paper px-4 focus-within:ring-4 ${
                tooMuch
                  ? "border-no ring-4 ring-no-soft focus-within:ring-no-soft"
                  : "border-line-strong focus-within:border-yes focus-within:ring-yes-soft"
              }`}
            >
              <input
                id={inputId}
                {...input}
                className="w-full min-w-0 bg-transparent text-[30px] font-[650] outline-none placeholder:text-line-strong"
              />
              <span className="text-[15px] font-semibold text-slate">{unit}</span>
            </div>
          </>
        )}
        {tooMuch && (
          <p className="mt-2.5 flex gap-2 text-[13px] text-no-ink">
            <Icon name="alert" size={15} weight={2.4} className="mt-0.5" />
            You have {formatTokens(balance)} {unit}. Enter{" "}
            {formatTokens(balance)} or less.
          </p>
        )}
        <div className="mt-2.5 flex gap-2">
          {[...quick, ["Max", balance ?? 0n] as const].map(
            ([label, amount]) => (
              <button
                key={label}
                disabled={balance === undefined && label !== "Max" && !buying}
                onClick={() => setText(toInput(amount))}
                className="h-[34px] flex-1 rounded-full bg-fog text-[13.5px] font-medium text-slate hover:text-ink"
              >
                {label}
              </button>
            ),
          )}
        </div>
      </div>

      <dl
        className={`grid gap-[11px] text-sm ${compact ? "rounded-2xl bg-fog px-4 py-3.5" : "border-t border-line pt-5"}`}
      >
        <Row label={buying ? "Shares you get" : "Shares you sell"}>
          {order ? `${formatShares(order.amount)} ${name}` : "–"}
        </Row>
        <Row label="Average price, with fee">
          {order ? formatAveragePrice(order.total, order.amount) : "–"}
        </Row>
        {!compact && (
          <>
            <Row label="Price impact">
              {order ? formatCents(order.priceImpact) : "–"}
            </Row>
            <Row label={`Trading fee (${market.feeBps / 100}%)`}>
              {order ? formatUsd(order.fee) : "–"}
            </Row>
          </>
        )}
        <Row label="Max slippage">
          <span className="relative inline-flex items-center">
            <select
              aria-label="Max slippage"
              value={slippageBps}
              onChange={(event) => setSlippageBps(Number(event.target.value))}
              className="appearance-none border-b border-dashed border-line-strong bg-transparent pr-5 font-semibold"
            >
              {SLIPPAGES.map((bps) => (
                <option key={bps} value={bps}>
                  {bps / 100}%
                </option>
              ))}
            </select>
            <Icon
              name="down"
              size={13}
              weight={2.2}
              className="pointer-events-none absolute right-0 text-slate"
            />
          </span>
        </Row>
        <div className="mt-1 flex items-baseline justify-between border-t border-line pt-4">
          <dt className="text-slate">
            {buying ? `If ${name} wins, you get` : "You receive"}
          </dt>
          <dd className="num text-[26px] text-ok">
            {order ? formatUsd(buying ? order.amount : order.total) : "–"}
          </dd>
        </div>
      </dl>

      {cta()}
      {buying && openFaucet && (
        <button
          className="-mt-2 text-center text-[13.5px] font-semibold text-yes"
          onClick={openFaucet}
        >
          Get test USDC
        </button>
      )}
      {!compact && (
        <p className="text-center text-[12.5px] text-slate">
          You’ll see a full summary before your wallet asks you to sign.
        </p>
      )}

      <ReviewDialog
        market={market}
        order={reviewing}
        newAccount={buying && shares?.[outcome] === null}
        stage={stage}
        onClose={() => setReviewing(null)}
        onConfirm={confirm}
      />
    </div>
  );
}

export function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-slate">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}
