"use client";

import Link from "next/link";
import { useState } from "react";

import { useShares } from "@/hooks/useBalances";
import { useNow } from "@/hooks/useNow";
import { changeToday, pricePoints } from "@/lib/chart";
import { RPC_URL } from "@/lib/deployment";
import {
  formatAgo,
  formatDate,
  formatDateTime,
  formatShares,
  formatTokens,
  formatUsd,
  formatUsdCompact,
  shortAddress,
} from "@/lib/format";
import type { LoadedHistory } from "@/lib/history";
import { poolValue } from "@/lib/lmsr";
import type { Market } from "@/lib/markets";
import { explorerUrl } from "@/lib/trade";

import { useAppState } from "./AppState";
import { Change } from "./Change";
import { CloseButton, Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { marketPercents, Volume } from "./MarketCard";
import { PositionCard } from "./PositionCard";
import { PriceChart } from "./PriceChart";
import {
  ChartSkeleton,
  MarketSkeleton,
  Skeleton,
  TradesSkeleton,
} from "./Skeleton";
import { TradeForm } from "./TradeForm";

const DAY = 86_400;
const ranges: [string, number][] = [
  ["1D", DAY],
  ["1W", 7 * DAY],
  ["1M", 30 * DAY],
  ["3M", 90 * DAY],
  ["All", Infinity],
];

export function MarketPage({
  address,
  initialOutcome,
  selling,
}: {
  address: string;
  /** From the link; may not be a valid outcome. */
  initialOutcome: number;
  /** Whether the link was to sell shares. */
  selling: boolean;
}) {
  const { status, markets, histories } = useAppState();
  const market = markets.find((market) => market.address === address);
  if (!market) {
    if (status === "loading") return <MarketSkeleton />;
    return (
      <p role="status" className="py-24 text-center text-slate">
        {status === "error"
          ? "Couldn’t reach Solana devnet. Reload to try again."
          : "This market doesn’t exist."}
      </p>
    );
  }
  return (
    <Detail
      market={market}
      history={histories[address]}
      initialOutcome={
        market.quantities[initialOutcome] === undefined ? 0 : initialOutcome
      }
      selling={selling}
    />
  );
}

function Detail({
  market,
  history,
  initialOutcome,
  selling,
}: {
  market: Market;
  history: LoadedHistory;
  initialOutcome: number;
  selling: boolean;
}) {
  const now = useNow();
  const shares = useShares(market);
  const [outcome, setOutcome] = useState(initialOutcome);
  const [range, setRange] = useState("All");
  // Only small screens trade in a sheet. Markets never load while prerendering,
  // so the screen can be asked here.
  const [sheetOpen, setSheetOpen] = useState(
    () => selling && !window.matchMedia("(min-width: 1024px)").matches,
  );

  const { metadata } = market;
  const percents = marketPercents(market);
  const binary = percents.length === 2;
  // A binary market has one story to tell; otherwise follow the selection.
  const charted = binary ? 0 : outcome;
  const tradable = market.status === "open" && now < market.closeTime;
  const seconds = ranges.find(([name]) => name === range)![1];
  const traders = new Set(history?.trades.map(({ trader }) => trader));
  const liquidity = poolValue(market.quantities, market.liquidity);
  const form = {
    market,
    outcome,
    onOutcome: setOutcome,
    shares,
    initialSide: selling ? ("sell" as const) : ("buy" as const),
  };

  const holdings = shares?.filter(Boolean).length ?? 0;

  const openSheet = (outcome: number) => {
    setOutcome(outcome);
    setSheetOpen(true);
  };

  return (
    <main className="mx-auto grid max-w-[1440px] grid-cols-1 items-start gap-x-7 gap-y-5 px-[18px] pb-32 md:px-10 md:pt-7 md:pb-12 lg:grid-cols-[minmax(0,1fr)_400px]">
      <nav className="col-span-full flex gap-2 text-sm text-slate">
        <Link
          href="/"
          aria-label="Back to markets"
          className="grid size-10 place-items-center rounded-full border border-line bg-paper text-ink md:hidden"
        >
          <Icon name="back" size={18} weight={2.2} />
        </Link>
        <span className="flex min-w-0 gap-2 max-md:hidden">
          <Link href="/" className="hover:text-ink">
            Markets
          </Link>
          / <span>{metadata.category}</span> /
          <b className="truncate font-medium text-ink">{metadata.question}</b>
        </span>
      </nav>

      <div className="grid min-w-0 gap-4 md:gap-6">
        <section>
          <div className="flex gap-2">
            <span className="chip border border-line !bg-paper">
              {metadata.category}
            </span>
            {tradable ? (
              <span className="chip !bg-ok-soft !text-ok">
                <span className="size-1.5 rounded-full bg-current" />
                Trading open
              </span>
            ) : (
              <span className="chip !bg-amber-soft !text-amber">
                {market.status === "open" ? "Trading closed" : market.status}
              </span>
            )}
          </div>
          <h1 className="mt-2 text-[23px] leading-[1.18] font-[650] tracking-[-0.025em] md:mt-3.5 md:mb-[18px] md:max-w-[24ch] md:text-[38px] md:leading-[1.1] md:tracking-[-0.03em]">
            {metadata.question}
          </h1>
          <dl className="flex flex-wrap gap-x-8 gap-y-3 text-[13.5px] text-slate max-md:hidden">
            {[
              [formatDateTime(market.closeTime), "Trading closes"],
              [<Volume key="volume" history={history} />, "Volume"],
              [formatUsdCompact(liquidity), "Liquidity"],
              [
                history === undefined ? (
                  <Skeleton key="traders" className="my-1 h-3.5 w-6" />
                ) : history ? (
                  `${traders.size}${history.truncated ? "+" : ""}`
                ) : (
                  "–"
                ),
                "Traders",
              ],
            ].map(([value, label], index) => (
              <div key={index} className="flex flex-col-reverse justify-end">
                <dt>{label}</dt>
                <dd className="text-[15px] font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {!tradable && <ClosedBanner market={market} />}

        <section className="grid grid-cols-1 items-end gap-4 md:grid-cols-[1fr_auto] md:rounded-[20px] md:border md:border-line md:bg-paper md:px-7 md:pt-7 md:pb-5">
            <div className="flex items-end gap-2.5 md:gap-3.5">
              <span className="num text-[76px] text-yes md:text-[88px]">
                {percents[charted]}%
              </span>
              <div className="pb-1.5">
                <b className="block text-[13.5px] font-semibold md:text-[15px]">
                  chance of {metadata.outcomes[charted]}
                </b>
                <Change points={changeToday(market, history, charted, now)} />
              </div>
            </div>
            <div className="flex gap-0.5 rounded-full p-[3px] max-md:order-last max-md:border max-md:border-line max-md:bg-paper md:bg-fog">
              {ranges.map(([name]) => (
                <button
                  key={name}
                  aria-pressed={range === name}
                  onClick={() => setRange(name)}
                  className="flex-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-slate aria-pressed:bg-ink aria-pressed:text-white md:aria-pressed:bg-paper md:aria-pressed:text-ink md:aria-pressed:shadow-[0_1px_2px_rgb(22_24_33/0.08)]"
                >
                  {name}
                </button>
              ))}
            </div>
          <div className="min-w-0 md:col-span-2">
            {history ? (
              <PriceChart
                points={pricePoints(market, history, charted, now, seconds)}
                now={now}
                outcome={metadata.outcomes[charted]}
              />
            ) : (
              <div className="relative grid h-[200px] place-items-center md:h-[300px]">
                {history === undefined ? (
                  <ChartSkeleton />
                ) : (
                  <p className="text-sm text-slate">
                    Couldn’t load the price history. Reload to try again.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        <dl className="grid grid-cols-2 gap-3 text-[12.5px] text-slate md:hidden">
          {[
            [<Volume key="volume" history={history} />, "Volume"],
            [formatDate(market.closeTime), "Trading closes"],
          ].map(([value, label], index) => (
            <div
              key={index}
              className="flex flex-col-reverse rounded-[14px] border border-line bg-paper px-3.5 py-3"
            >
              <dt>{label}</dt>
              <dd className="text-[15px] font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
          <PositionCard market={market} history={history} shares={shares} />
          {/* Beside several holdings, stretching would leave a large gap. */}
          <section
            className={`panel flex flex-col p-6 ${holdings > 1 ? "self-start" : ""}`}
          >
            <h2 className="panel-title mb-[18px]">How this resolves</h2>
            <p className="max-w-[52ch] text-[14.5px] leading-[1.55] text-body">
              {metadata.description}
            </p>
            <ul className="mt-4 grid gap-2.5 text-sm">
              {[
                `Anyone can propose the answer with a ${formatTokens(market.bond)} USDC bond.`,
                "Anyone can dispute it before it becomes final.",
                "Winning shares redeem for $1.00 each in USDC.",
              ].map((rule) => (
                <li key={rule} className="flex gap-2.5">
                  <Icon
                    name="check"
                    weight={2.4}
                    className="mt-[3px] text-ok"
                  />
                  {rule}
                </li>
              ))}
            </ul>
            <p
              className={`flex justify-between border-t border-line pt-4 text-[13.5px] text-slate max-xl:mt-[18px] ${holdings > 1 ? "mt-[18px]" : "mt-auto"}`}
            >
              Source
              <b className="font-semibold text-ink">{metadata.source}</b>
            </p>
          </section>
        </div>

        <RecentTrades market={market} history={history} now={now} />
      </div>

      <aside className="panel sticky top-6 p-[22px] max-lg:hidden">
        {tradable ? (
          <TradeForm {...form} />
        ) : (
          <div className="grid gap-4 py-6 text-center text-slate">
            <p>This market no longer takes trades.</p>
            <Link
              href={`/resolve/${market.address}`}
              className="btn btn-primary"
            >
              See the result
            </Link>
          </div>
        )}
      </aside>

      {tradable && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-2 gap-2.5 border-t border-line bg-paper px-[18px] pt-3.5 pb-[max(18px,env(safe-area-inset-bottom))] lg:hidden">
            {binary ? (
              metadata.outcomes.map((name, index) => (
                <button
                  key={index}
                  className={`btn !h-[52px] ${index === 0 ? "btn-yes-solid" : "btn-no"}`}
                  onClick={() => openSheet(index)}
                >
                  Buy {name} <span className="price">{percents[index]}¢</span>
                </button>
              ))
            ) : (
              <button
                className="btn btn-yes-solid col-span-2 !h-[52px]"
                onClick={() => openSheet(outcome)}
              >
                Trade
              </button>
            )}
          </div>
          <Dialog
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            labelledBy="sheet-title"
            className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-[560px] rounded-t-[28px] px-5 pt-2.5 pb-8"
          >
            <span className="mx-auto mb-3 block h-[5px] w-10 rounded-[3px] bg-line-strong" />
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id="sheet-title" className="text-lg font-[650]">
                  Trade
                </h2>
                <p className="text-[13.5px] text-slate">{metadata.question}</p>
              </div>
              <CloseButton onClick={() => setSheetOpen(false)} />
            </div>
            <TradeForm {...form} compact onDone={() => setSheetOpen(false)} />
          </Dialog>
        </>
      )}
    </main>
  );
}

function ClosedBanner({ market }: { market: Market }) {
  const waiting = market.status === "open" || market.status === "closed";
  return (
    <div className="grid grid-cols-[20px_1fr] gap-3 rounded-2xl bg-amber-soft px-4 py-3.5 text-[13.5px] text-[#7a5214]">
      <Icon name="clock" size={20} />
      <span>
        <b className="block text-[14.5px] font-bold text-[#5c3d0e]">
          Trading closed on {formatDate(market.closeTime)}
        </b>
        {waiting
          ? `Waiting for someone to propose the answer. Anyone can propose it by posting a ${formatTokens(market.bond)} USDC bond.`
          : `This market is ${market.status}.`}{" "}
        <Link
          href={`/resolve/${market.address}`}
          className="font-bold underline underline-offset-2"
        >
          {waiting ? "Propose the answer" : "See the result"}
        </Link>
      </span>
    </div>
  );
}

const SHOWN_TRADES = 10;

function RecentTrades({
  market,
  history,
  now,
}: {
  market: Market;
  history: LoadedHistory;
  now: number;
}) {
  const recent = history?.trades.slice(-SHOWN_TRADES).reverse();
  return (
    <section className="panel px-6 pt-6 pb-2">
      <h2 className="panel-title mb-1.5">Recent trades</h2>
      {history === undefined ? (
        <TradesSkeleton />
      ) : (
        !recent?.length && (
          <p className="py-6 text-sm text-slate">
            {recent
              ? "No trades yet. Yours could be the first."
              : "Couldn’t load the trades. Reload to try again."}
          </p>
        )
      )}
      <ul className="divide-y divide-line">
        {recent?.map((trade) => {
          const no = market.quantities.length === 2 && trade.outcome === 1;
          return (
            <li key={trade.signature}>
              <a
                href={explorerUrl(trade.signature, RPC_URL)}
                target="_blank"
                rel="noreferrer"
                className="grid grid-cols-[34px_1fr_auto] items-center gap-3.5 py-[13px] text-sm md:grid-cols-[34px_1fr_auto_72px]"
              >
                <span
                  className={`size-[34px] rounded-full opacity-15 ${no ? "bg-no" : "bg-yes"}`}
                />
                <span className="text-slate">
                  <b className="font-semibold text-ink">
                    {shortAddress(trade.trader)}
                  </b>{" "}
                  {trade.isBuy ? "bought" : "sold"}{" "}
                  <b className={`font-semibold ${no ? "text-no" : "text-yes"}`}>
                    {market.metadata.outcomes[trade.outcome]}
                  </b>
                  , {formatShares(trade.amount)} shares
                </span>
                <span className="font-semibold">
                  {formatUsd(
                    trade.isBuy
                      ? trade.collateral + trade.fee
                      : trade.collateral - trade.fee,
                  )}
                </span>
                <span className="text-right text-[13px] text-faint max-md:hidden">
                  {formatAgo(now - trade.time)}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
