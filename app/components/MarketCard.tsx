import Link from "next/link";

import type { LoadedHistory } from "@/lib/history";
import {
  formatDate,
  formatShortDate,
  formatTimeLeft,
  formatUsdCompact,
  toPercents,
} from "@/lib/format";
import { poolValue, prices } from "@/lib/lmsr";
import type { Market } from "@/lib/markets";
import { volume } from "@/lib/position";
import { changeToday, pricePoints } from "@/lib/chart";

import { Change } from "./Change";
import { Sparkline } from "./PriceChart";
import { ChartSkeleton, Skeleton } from "./Skeleton";

export const marketPercents = (market: Market) =>
  toPercents(prices(market.quantities, market.liquidity));

/** "$1.2K+" when there is more history than was read. */
export function Volume({ history }: { history: LoadedHistory }) {
  if (history === undefined) {
    return <Skeleton className="!inline-block h-[0.9em] w-12 align-middle" />;
  }
  if (history === null) return "–";
  return `${formatUsdCompact(volume(history.trades))}${history.truncated ? "+" : ""}`;
}

const tradeLink = (market: Market, outcome: number) =>
  `/market/${market.address}?outcome=${outcome}`;

const statusText = (market: Market) =>
  market.status === "open"
    ? `Closes ${formatShortDate(market.closeTime)}`
    : market.status[0].toUpperCase() + market.status.slice(1);

function SplitBar({ percents }: { percents: number[] }) {
  return (
    <div className="flex h-1.5 gap-[3px]">
      <span className="rounded-[3px] bg-yes" style={{ flex: percents[0] }} />
      <span
        className="rounded-[3px] bg-no opacity-85"
        style={{ flex: percents[1] }}
      />
    </div>
  );
}

export function MarketCard({
  market,
  history,
}: {
  market: Market;
  history: LoadedHistory;
}) {
  const { metadata } = market;
  const percents = marketPercents(market);
  const binary = percents.length === 2;
  const largest = Math.max(...percents);

  return (
    <article className="panel flex flex-col px-[22px] pt-[22px] pb-5">
      <div className="flex items-center justify-between">
        <span className="chip">{metadata.category}</span>
        <span className="text-[12.5px] text-slate">{statusText(market)}</span>
      </div>
      <h3 className="mt-3.5 mb-[18px] min-h-11 text-[17px] leading-[1.3] font-semibold tracking-[-0.01em]">
        <Link href={`/market/${market.address}`} className="hover:text-yes">
          {metadata.question}
        </Link>
      </h3>

      {binary ? (
        <>
          <div className="mb-3 flex items-baseline gap-2">
            <span className="num text-[46px]">{percents[0]}%</span>
            <span className="text-[13.5px] text-slate">
              chance of {metadata.outcomes[0]}
            </span>
          </div>
          <SplitBar percents={percents} />
          <div className="mt-[18px] grid grid-cols-2 gap-2">
            {metadata.outcomes.map((name, outcome) => (
              <Link
                key={outcome}
                href={tradeLink(market, outcome)}
                className={`btn !h-[42px] !justify-between !px-4 !text-sm ${outcome === 0 ? "btn-yes" : "btn-no"}`}
              >
                <span className="truncate">{name}</span>
                <span className="price">{percents[outcome]}¢</span>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <ul className="mb-0.5 grid gap-[11px]">
          {metadata.outcomes.map((name, outcome) => (
            <li key={outcome}>
              <Link
                href={tradeLink(market, outcome)}
                className="grid grid-cols-[110px_1fr_44px] items-center gap-3 text-sm hover:text-yes"
              >
                <span className="truncate">{name}</span>
                <span className="h-1.5 overflow-hidden rounded-[3px] bg-fog">
                  {/* Relative to the leader, as in the mockup: with many
                      outcomes every bar would be short otherwise. */}
                  <span
                    className="block h-full rounded-[3px] bg-yes"
                    style={{
                      width: `${(percents[outcome] / Math.max(1, largest)) * 75}%`,
                    }}
                  />
                </span>
                <span className="num text-right text-[22px]">
                  {percents[outcome]}%
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex justify-between pt-4 text-[12.5px] text-slate">
        <span><Volume history={history} /> volume</span>
        <span>{binary ? "Binary" : `${percents.length} outcomes`}</span>
      </div>
    </article>
  );
}

/** The short card in the phone list. */
export function CompactCard({
  market,
  history,
}: {
  market: Market;
  history: LoadedHistory;
}) {
  const percents = marketPercents(market);
  const top = percents.indexOf(Math.max(...percents));
  return (
    <Link
      href={`/market/${market.address}`}
      className="panel grid grid-cols-[1fr_auto] items-center gap-x-3.5 gap-y-1 p-4"
    >
      <span className="leading-[1.3] font-semibold">
        {market.metadata.question}
      </span>
      <span className="num text-right text-[34px]">
        {percents.length === 2 ? percents[0] : percents[top]}%
      </span>
      <span className="text-[12.5px] text-slate">
        <Volume history={history} /> volume · {statusText(market)}
      </span>
      <span className="text-right text-[12.5px] text-slate">
        {market.metadata.outcomes[percents.length === 2 ? 0 : top]}
      </span>
      {percents.length === 2 && (
        <div className="col-span-2 mt-2.5">
          <SplitBar percents={percents} />
        </div>
      )}
    </Link>
  );
}

export function FeaturedMarket({
  market,
  history,
  now,
}: {
  market: Market;
  history: LoadedHistory;
  now: number;
}) {
  const { metadata } = market;
  const percents = marketPercents(market);
  const points = pricePoints(market, history, 0, now);

  return (
    <article className="panel grid gap-8 p-[18px] md:px-9 md:py-8 lg:grid-cols-2">
      <div>
        <div className="flex gap-2">
          <span className="chip">{metadata.category}</span>
          <span className="chip">Closes {formatDate(market.closeTime)}</span>
        </div>
        <h1 className="mt-2.5 mb-3 text-[19px] leading-[1.22] font-[650] tracking-[-0.02em] md:mt-3.5 md:mb-[26px] md:max-w-[15ch] md:text-[34px] md:leading-[1.12] md:tracking-[-0.025em]">
          <Link href={`/market/${market.address}`}>{metadata.question}</Link>
        </h1>
        <div className="flex items-end gap-2.5 md:gap-4">
          <span className="num text-[68px] text-yes md:text-[132px]">
            {percents[0]}%
          </span>
          <div className="pb-1.5 md:pb-2.5">
            <span className="block text-[13.5px] text-slate md:text-base md:font-semibold md:text-ink">
              chance of {metadata.outcomes[0]}
            </span>
            <Change points={changeToday(market, history, 0, now)} />
          </div>
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2 md:mt-7 md:flex md:gap-2.5">
          {metadata.outcomes.map((name, outcome) => (
            <Link
              key={outcome}
              href={tradeLink(market, outcome)}
              className={`btn md:!h-[52px] md:!px-6 md:!text-base ${outcome === 0 ? "btn-yes-solid" : "btn-no"}`}
            >
              Buy {name} <span className="price">{percents[outcome]}¢</span>
            </Link>
          ))}
        </div>
        <dl className="mt-7 flex gap-7 text-[13.5px] text-slate max-md:hidden">
          {[
            [<Volume key="volume" history={history} />, "Volume"],
            [
              formatUsdCompact(poolValue(market.quantities, market.liquidity)),
              "Liquidity",
            ],
            [metadata.source, "Resolves from"],
          ].map(([value, label], index) => (
            <div key={index} className="flex flex-col-reverse justify-end">
              <dt>{label}</dt>
              <dd className="text-[15px] font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="relative flex flex-col max-lg:hidden">
        {history ? (
          <>
            <Sparkline points={points} now={now} />
            <div className="mt-2 flex justify-between text-xs text-faint">
              <span>{formatShortDate(points[0].time)}</span>
              <span>Now</span>
            </div>
          </>
        ) : (
          history === undefined && <ChartSkeleton />
        )}
      </div>
    </article>
  );
}

export function EndingSoon({
  markets,
  now,
}: {
  markets: Market[];
  now: number;
}) {
  return (
    <aside className="panel px-6 pt-6 pb-2 max-md:hidden">
      <h2 className="panel-title">Ending soon</h2>
      <ul className="mt-2 divide-y divide-line">
        {markets.map((market) => {
          const percents = marketPercents(market);
          const top =
            percents.length === 2 ? 0 : percents.indexOf(Math.max(...percents));
          return (
            <li key={market.address}>
              <Link
                href={`/market/${market.address}`}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-4"
              >
                <span className="text-[14.5px] leading-[1.35] font-medium">
                  {market.metadata.question}
                  <span className="mt-1 block text-[12.5px] font-semibold text-amber">
                    {formatTimeLeft(market.closeTime - now)}
                  </span>
                </span>
                <span
                  className="num text-right text-[30px]"
                  title={market.metadata.outcomes[top]}
                >
                  {percents[top]}%
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
