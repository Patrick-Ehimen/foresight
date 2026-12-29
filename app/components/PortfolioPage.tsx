"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { useAllShares, useCollateralBalance } from "@/hooks/useBalances";
import { useNow } from "@/hooks/useNow";
import { RPC_URL } from "@/lib/deployment";
import {
  formatAveragePrice,
  formatCents,
  formatDate,
  formatShares,
  formatShortDateTime,
  formatTokens,
  formatUsd,
} from "@/lib/format";
import type { LoadedHistory } from "@/lib/history";
import {
  type Activity,
  activityOf,
  allTimeProfit,
  type Position,
  sum,
  toPosition,
} from "@/lib/portfolio";
import { explorerUrl } from "@/lib/trade";

import { useAppState } from "./AppState";
import { TabBar } from "./Header";
import { Icon } from "./Icon";
import { answerName, OutcomeChip } from "./Outcome";
import { type Claim, RedeemDialog } from "./RedeemDialog";
import { Skeleton, TableSkeleton } from "./Skeleton";
import { useWalletDialog } from "./WalletDialog";

const tabs = ["Open", "Awaiting result", "Redeemable", "History"] as const;
type Tab = (typeof tabs)[number];
const stateOf: Partial<Record<Tab, Position["state"]>> = {
  Open: "open",
  "Awaiting result": "awaiting",
  Redeemable: "redeemable",
};

export function PortfolioPage() {
  const { publicKey, connecting } = useWallet();
  const openWallets = useWalletDialog();
  return (
    <>
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-4 px-[18px] pb-28 md:gap-6 md:px-10 md:pt-10 md:pb-12">
        <h1 className="text-2xl font-[650] tracking-[-0.02em] md:sr-only">
          Portfolio
        </h1>
        {publicKey ? (
          <Portfolio wallet={publicKey.toBase58()} />
        ) : (
          <Empty
            title="Your portfolio lives in your wallet"
            text="Connect it to see your shares, their live value, and anything ready to redeem."
          >
            <button
              className="btn btn-primary"
              disabled={connecting}
              onClick={openWallets}
            >
              {connecting ? "Connecting…" : "Connect wallet"}
            </button>
          </Empty>
        )}
      </main>
      <TabBar />
    </>
  );
}

function Empty({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <section className="panel grid justify-items-center gap-3 px-6 py-16 text-center md:py-24">
      <span className="mb-1 grid size-14 place-items-center rounded-full bg-fog text-slate">
        <Icon name="pulse" size={24} />
      </span>
      <b className="text-lg font-[650]">{title}</b>
      <p className="mb-2 max-w-[42ch] text-[15px] text-slate">{text}</p>
      {children}
    </section>
  );
}

function Portfolio({ wallet }: { wallet: string }) {
  const { status, markets, histories, resolutions } = useAppState();
  const now = useNow();
  const cash = useCollateralBalance();
  const shares = useAllShares(markets);
  const [tab, setTab] = useState<Tab>("Open");
  const [claim, setClaim] = useState<Claim | null>(null);

  if (status === "error" && markets.length === 0) {
    return (
      <p role="status" className="py-24 text-center text-slate">
        Couldn’t reach Solana devnet. Reload to try again.
      </p>
    );
  }
  const known = status !== "loading" && (shares || markets.length === 0);
  if (!known || cash === undefined) return <PortfolioSkeleton />;

  const positions = markets.flatMap((market, index) =>
    (shares?.[index] ?? []).flatMap((amount, outcome) =>
      amount
        ? toPosition(
            market,
            outcome,
            amount,
            wallet,
            resolutions[market.address],
            histories[market.address],
            now,
          )
        : [],
    ),
  );
  const loaded = markets.map(({ address }) => histories[address]);
  const loading = loaded.some((history) => history === undefined);
  const profit = allTimeProfit(positions, loaded, wallet);
  const activity = activityOf(markets, histories, wallet);

  const inState = (state: Position["state"]) =>
    positions.filter((position) => position.state === state);
  const redeemable = inState("redeemable");
  const lost = inState("lost");
  const total = (list: Position[]) => sum(list.map(({ value }) => value));
  const live = total(inState("open")) + total(inState("awaiting"));
  const ready = total(redeemable);
  const shown = stateOf[tab] ? inState(stateOf[tab]) : [];

  const redeem = (position: Position) =>
    setClaim({
      ...position,
      payout: position.value,
      ...position.settled!,
    });

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <div>
          <span className="text-[13px] text-slate">Total value</span>
          <div className="flex items-end gap-x-5 gap-y-2 max-md:flex-col max-md:items-start">
            <span className="num mt-1.5 text-[64px] md:text-[104px]">
              <small className="text-[0.5em] text-slate">$</small>
              {formatTokens(cash + live + ready)}
            </span>
            {loading ? (
              <Skeleton className="h-4 w-32 md:mb-4" />
            ) : (
              profit && (
                <span
                  className={`text-[15px] font-semibold md:pb-2 ${profit.profit < 0n ? "text-no-ink" : "text-ok"}`}
                >
                  <Signed amount={profit.profit} /> (
                  {(Math.abs(profit.ratio) * 100).toFixed(1)}%)
                  <span className="font-normal text-slate max-md:ml-1.5 md:block md:text-[13.5px]">
                    All time
                  </span>
                </span>
              )
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-[13px] text-slate max-md:w-full md:flex md:gap-10 md:pb-2">
          {[
            [formatTokens(cash), "USDC in wallet"],
            [formatUsd(live), "In open positions"],
            [formatUsd(ready), "Ready to redeem"],
          ].map(([value, label], index) => (
            <div
              key={label}
              className={`flex flex-col-reverse justify-end max-md:rounded-[14px] max-md:border max-md:border-line max-md:bg-paper max-md:px-3.5 max-md:py-3 ${index === 2 ? "max-md:hidden" : ""}`}
            >
              <dt>{label}</dt>
              <dd className="text-[17px] font-[650] text-ink md:text-xl">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {redeemable.map((position) => (
        <ClaimBanner
          key={`${position.market.address}-${position.outcome}`}
          position={position}
          onRedeem={() => redeem(position)}
        />
      ))}

      {positions.length === 0 && activity.length === 0 && !loading ? (
        <Empty
          title="No positions yet"
          text="When you buy shares in a market, they show up here with their live value."
        >
          <Link href="/" className="btn btn-primary">
            Browse markets
          </Link>
        </Empty>
      ) : (
        <section className="panel min-w-0 max-md:contents">
          <div className="flex items-center justify-between gap-4 md:px-6 md:py-[22px]">
            <div className="flex gap-1.5 overflow-x-auto max-md:-mx-[18px] max-md:px-[18px]">
              {tabs.map((name) => (
                <button
                  key={name}
                  className="tab"
                  aria-pressed={tab === name}
                  onClick={() => setTab(name)}
                >
                  {name}
                  {stateOf[name] && (
                    <b className="ml-2 font-semibold opacity-60">
                      {inState(stateOf[name]).length}
                    </b>
                  )}
                </button>
              ))}
            </div>
            <span className="text-[13px] text-slate max-lg:hidden">
              {tab === "Open"
                ? "Value is what selling now would pay. Prices update live."
                : "Prices update live"}
            </span>
          </div>
          {tab === "History" ? (
            <HistoryList activity={activity} lost={lost} loading={loading} />
          ) : shown.length === 0 ? (
            <p className="py-14 text-center text-slate md:border-t md:border-line">
              {
                {
                  Open: "You have no open positions.",
                  "Awaiting result": "Nothing is waiting for a result.",
                  Redeemable: "Nothing to redeem right now.",
                }[tab]
              }
            </p>
          ) : (
            <PositionTable
              positions={shown}
              histories={histories}
              onRedeem={redeem}
            />
          )}
        </section>
      )}
      <RedeemDialog claim={claim} onClose={() => setClaim(null)} />
    </>
  );
}

const Signed = ({ amount }: { amount: bigint }) => (
  <>
    {amount >= 0n && "+"}
    {formatUsd(amount)}
  </>
);

function ClaimBanner({
  position: { market, outcome, amount, value, settled },
  onRedeem,
}: {
  position: Position;
  onRedeem: () => void;
}) {
  const answer = settled!.answer;
  return (
    <section className="flex items-center gap-[18px] rounded-[20px] bg-yes p-[18px] text-white max-md:flex-col max-md:items-stretch md:px-6 md:py-5">
      <span className="grid size-12 flex-none place-items-center rounded-2xl bg-white/15 max-md:hidden">
        <Icon name="check" size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <b className="block text-base font-[650] md:text-[17px]">
          “{market.metadata.question}”{" "}
          {answer === "invalid"
            ? "was called invalid"
            : `resolved ${answerName(market, answer)}`}
        </b>
        <span className="text-sm text-white/80">
          Your {formatShares(amount)} {answerName(market, outcome)} shares are
          worth {formatUsd(value)}. Redeem them to get USDC back in your wallet.
        </span>
      </div>
      <button
        className="btn !h-12 bg-white !px-6 text-yes-ink"
        onClick={onRedeem}
      >
        Redeem {formatUsd(value)}
      </button>
    </section>
  );
}

const columns =
  "md:grid-cols-[minmax(0,2.6fr)_minmax(0,1fr)_0.7fr_0.7fr_0.7fr_0.9fr_0.9fr_120px]";

function PositionTable({
  positions,
  histories,
  onRedeem,
}: {
  positions: Position[];
  histories: Readonly<Record<string, LoadedHistory>>;
  onRedeem: (position: Position) => void;
}) {
  const live = positions[0].state === "open";
  return (
    <>
      <div
        aria-hidden
        className={`grid gap-4 border-t border-line px-6 py-2.5 text-[12.5px] font-medium text-slate max-md:hidden ${columns}`}
      >
        <span>Market</span>
        <span>Outcome</span>
        {["Shares", "Avg price", live ? "Price now" : "Last price", "Value", "Profit"].map(
          (name) => (
            <span key={name} className="text-right">
              {name}
            </span>
          ),
        )}
      </div>
      <ul className="max-md:grid max-md:gap-3">
        {positions.map((position) => (
          <PositionRow
            key={`${position.market.address}-${position.outcome}`}
            position={position}
            loading={histories[position.market.address] === undefined}
            onRedeem={() => onRedeem(position)}
          />
        ))}
      </ul>
    </>
  );
}

function PositionRow({
  position,
  loading,
  onRedeem,
}: {
  position: Position;
  loading: boolean;
  onRedeem: () => void;
}) {
  const { market, outcome, amount, state, cost, value, chance } = position;
  const { address, metadata, closeTime } = market;
  const profit = cost === null ? null : value - cost;
  const wait = <Skeleton className="!inline-block h-4 w-12 align-middle" />;
  const average = loading
    ? wait
    : cost === null
      ? "–"
      : formatAveragePrice(cost, amount);
  const gain = loading ? (
    wait
  ) : profit === null ? (
    "–"
  ) : (
    <span
      className={`font-semibold ${profit < 0n ? "text-no-ink" : "text-ok"}`}
    >
      <Signed amount={profit} />
    </span>
  );
  const href =
    state === "open"
      ? `/market/${address}?outcome=${outcome}&side=sell`
      : `/resolve/${address}`;
  const button = "btn !h-9 w-full !px-4 !text-[13.5px]";

  return (
    <li className="md:border-t md:border-line">
      <div
        className={`hidden items-center gap-4 px-6 py-[18px] text-[14.5px] md:grid ${columns}`}
      >
        <span className="grid gap-[3px]">
          <Link
            href={`/market/${address}`}
            className="leading-[1.3] font-semibold hover:text-yes"
          >
            {metadata.question}
          </Link>
          <span className="text-[12.5px] text-slate">
            {state === "open" ? "Closes" : "Closed"} {formatDate(closeTime)}
          </span>
        </span>
        <span className="min-w-0">
          <OutcomeChip market={market} answer={outcome} />
        </span>
        <span className="text-right">{formatShares(amount)}</span>
        <span className="text-right">{average}</span>
        <span className="text-right">{formatCents(chance)}</span>
        <span className="text-right font-semibold">{formatUsd(value)}</span>
        <span className="text-right">{gain}</span>
        {state === "redeemable" ? (
          <button className={`${button} btn-yes-solid`} onClick={onRedeem}>
            Redeem
          </button>
        ) : (
          <Link href={href} className={`${button} btn-ghost`}>
            {state === "open" ? "Sell" : "View"}
          </Link>
        )}
      </div>
      <Link
        href={href}
        className="panel grid grid-cols-[1fr_auto] gap-x-3.5 gap-y-2 p-4 md:hidden"
      >
        <span className="leading-[1.3] font-semibold">{metadata.question}</span>
        <span className="text-right font-[650]">{formatUsd(value)}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-slate">
          <OutcomeChip market={market} answer={outcome} />
          {formatShares(amount)} shares at {average}
        </span>
        <span className="text-right text-[13.5px]">{gain}</span>
      </Link>
    </li>
  );
}

const verbs: Record<Activity["kind"], string> = {
  bought: "Bought",
  sold: "Sold",
  redeemed: "Redeemed",
  proposed: "Proposed",
  disputed: "Disputed the answer",
};

function HistoryList({
  activity,
  lost,
  loading,
}: {
  activity: Activity[];
  lost: Position[];
  loading: boolean;
}) {
  if (activity.length === 0 && lost.length === 0 && !loading) {
    return (
      <p className="py-14 text-center text-slate md:border-t md:border-line">
        Nothing yet.
      </p>
    );
  }
  const row =
    "grid grid-cols-[1fr_auto] items-center gap-4 border-t border-line px-5 py-3.5 text-sm md:px-6";
  return (
    <ul className="max-md:overflow-hidden max-md:rounded-[20px] max-md:border max-md:border-line max-md:bg-paper">
      {lost.map(({ market, outcome, amount, cost }) => (
        <li key={`${market.address}-${outcome}`} className={row}>
          <span className="min-w-0 text-slate">
            <b className="font-semibold text-ink">
              {formatShares(amount)} {answerName(market, outcome)} shares didn’t
              win
            </b>
            <Link
              href={`/resolve/${market.address}`}
              className="block truncate text-[12.5px] hover:text-ink"
            >
              {market.metadata.question}
            </Link>
          </span>
          <span className="font-semibold text-no-ink">
            {cost === null ? "–" : formatUsd(-cost)}
          </span>
        </li>
      ))}
      {activity.map(
        ({ key, kind, market, outcome, amount, money, time, signature }) => (
          <li key={key}>
            <a
              href={explorerUrl(signature, RPC_URL)}
              target="_blank"
              rel="noreferrer"
              className={`${row} hover:bg-fog/60`}
            >
              <span className="min-w-0 text-slate">
                <b className="font-semibold text-ink">
                  {verbs[kind]}{" "}
                  {amount !== null && `${formatShares(amount)} `}
                  {outcome !== null && answerName(market, outcome)}
                  {amount !== null && " shares"}
                </b>
                <span className="block truncate text-[12.5px]">
                  {market.metadata.question}
                </span>
              </span>
              <span className="text-right">
                <b
                  className={`font-semibold ${money > 0n ? "text-ok" : "text-ink"}`}
                >
                  <Signed amount={money} />
                </b>
                <span className="block text-[12.5px] text-faint">
                  {formatShortDateTime(time)}
                </span>
              </span>
            </a>
          </li>
        ),
      )}
      {loading && (
        <li className={row}>
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-4 w-16" />
        </li>
      )}
    </ul>
  );
}

function PortfolioSkeleton() {
  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-3">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-[58px] w-60 md:h-[90px] md:w-[340px]" />
        </div>
        <div className="flex gap-10 max-md:hidden">
          {[0, 1, 2].map((i) => (
            <span key={i} className="grid gap-2 pb-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-3.5 w-28" />
            </span>
          ))}
        </div>
      </section>
      <TableSkeleton label="Loading your positions…" />
    </>
  );
}
