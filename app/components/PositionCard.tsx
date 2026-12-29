"use client";

import { useWallet } from "@solana/wallet-adapter-react";

import {
  formatAveragePrice,
  formatShares,
  formatUsd,
} from "@/lib/format";
import type { LoadedHistory } from "@/lib/history";
import { quoteSell } from "@/lib/lmsr";
import type { Market } from "@/lib/markets";
import { costBasis } from "@/lib/position";

import { Icon } from "./Icon";
import { HoldingSkeleton } from "./Skeleton";
import { useWalletDialog } from "./WalletDialog";

export function PositionCard({
  market,
  history,
  shares,
}: {
  market: Market;
  history: LoadedHistory;
  shares: (bigint | null)[] | undefined;
}) {
  const { publicKey } = useWallet();
  const openWallets = useWalletDialog();
  const held = (shares ?? []).flatMap((amount, outcome) =>
    amount ? [{ amount, outcome }] : [],
  );

  return (
    <section className="panel p-6">
      <h2 className="panel-title mb-[18px]">Your position</h2>
      {publicKey && !shares ? (
        <HoldingSkeleton />
      ) : held.length > 0 && publicKey ? (
        <div className="grid gap-6">
          {held.map(({ amount, outcome }) => (
            <Holding
              key={outcome}
              market={market}
              outcome={outcome}
              amount={amount}
              cost={
                history
                  ? costBasis(
                      history,
                      publicKey.toBase58(),
                      outcome,
                      amount,
                    )
                  : null
              }
            />
          ))}
        </div>
      ) : (
        <div className="grid justify-items-center gap-2.5 py-5 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-fog text-slate">
            <Icon name="pulse" size={24} />
          </span>
          <b className="text-base font-[650]">No position yet</b>
          <p className="max-w-[30ch] text-[13.5px] text-slate">
            When you buy shares in this market, they show up here with their
            live value.
          </p>
          {!publicKey && (
            <button
              className="btn btn-primary mt-1 !h-[42px] !text-sm"
              onClick={openWallets}
            >
              Connect wallet
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Holding({
  market,
  outcome,
  amount,
  cost,
}: {
  market: Market;
  outcome: number;
  amount: bigint;
  /** Null when it can't be worked out from the trades. */
  cost: bigint | null;
}) {
  const name = market.metadata.outcomes[outcome];
  const no = market.quantities.length === 2 && outcome === 1;
  // What selling everything now would really pay, not shares times price.
  const value = market.status === "open" ? sellValue(market, outcome, amount) : null;
  const profit = cost !== null && value !== null ? value - cost : null;

  return (
    <div>
      <p className="flex items-baseline gap-2.5">
        <span className={`num text-[52px] ${no ? "text-no" : "text-yes"}`}>
          {formatShares(amount)}
        </span>
        <span className="text-slate">{name} shares</span>
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-4 text-[13.5px] text-slate">
        <Fact label="Average price">
          {cost === null ? "–" : formatAveragePrice(cost, amount)}
        </Fact>
        <Fact label="Value now">{value === null ? "–" : formatUsd(value)}</Fact>
        <Fact label="Cost">{cost === null ? "–" : formatUsd(cost)}</Fact>
        <Fact label="Profit if you sell now">
          {profit === null || !cost ? (
            "–"
          ) : (
            <span className={profit < 0n ? "text-no-ink" : "text-ok"}>
              {profit >= 0n && "+"}
              {formatUsd(profit)} (
              {((Math.abs(Number(profit)) / Number(cost)) * 100).toFixed(1)}%)
            </span>
          )}
        </Fact>
      </dl>
      <p
        className={`mt-5 flex justify-between rounded-[14px] px-4 py-3.5 text-sm ${no ? "bg-no-soft text-no-ink" : "bg-yes-soft text-yes-ink"}`}
      >
        If {name} wins, you get <b className="font-bold">{formatUsd(amount)}</b>
      </p>
    </div>
  );
}

function sellValue(market: Market, outcome: number, amount: bigint) {
  // The balance can be newer than the market for a moment after a trade.
  return amount <= market.quantities[outcome]
    ? quoteSell(market, outcome, amount).total
    : null;
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt>{label}</dt>
      <dd className="text-base font-semibold text-ink">{children}</dd>
    </div>
  );
}
