"use client";

import { useState } from "react";

import { useNow } from "@/hooks/useNow";
import { poolValue } from "@/lib/lmsr";
import type { Market } from "@/lib/markets";
import { volume } from "@/lib/position";

import { useAppState } from "./AppState";
import { Search, TabBar } from "./Header";
import { Icon } from "./Icon";
import {
  CompactCard,
  EndingSoon,
  FeaturedMarket,
  MarketCard,
} from "./MarketCard";
import { MarketsSkeleton } from "./Skeleton";

const sorts = ["Volume", "Liquidity", "Closing date"] as const;
type Sort = (typeof sorts)[number];

const descending = (a: bigint, b: bigint) => (a === b ? 0 : a > b ? -1 : 1);

export function MarketsPage() {
  const { status, markets, histories, search } = useAppState();
  const now = useNow();
  const [tab, setTab] = useState("Trending");
  const [sort, setSort] = useState<Sort>("Volume");

  // All at once, so the page doesn't reorder as each history arrives.
  const volumesKnown = markets.every(
    (market) => histories[market.address] !== undefined,
  );
  const traded = (market: Market) =>
    volume((volumesKnown && histories[market.address]?.trades) || []);
  // `markets` is sorted by closing time, and sorting keeps the order of ties.
  const open = markets.filter(
    (market) => market.status === "open" && market.closeTime > now,
  );
  const byVolume = open.toSorted((a, b) => descending(traded(a), traded(b)));
  const featured = byVolume.find((market) => market.quantities.length === 2);

  const query = search.trim().toLowerCase();
  const browsing = tab === "Trending" && !query;
  const categories = [
    ...new Set(markets.map((market) => market.metadata.category)),
  ].sort();

  const matching = markets.filter(({ metadata }) =>
    query
      ? `${metadata.question} ${metadata.category} ${metadata.outcomes.join(" ")}`
          .toLowerCase()
          .includes(query)
      : !categories.includes(tab) || metadata.category === tab,
  );
  const listed =
    tab === "Ending soon"
      ? matching.filter((market) => open.includes(market))
      : tab === "New"
        ? matching.toSorted(
            (a, b) =>
              (histories[b.address]?.createdAt ?? 0) -
              (histories[a.address]?.createdAt ?? 0),
          )
        : matching.toSorted((a, b) =>
            sort === "Volume"
              ? descending(traded(a), traded(b))
              : sort === "Liquidity"
                ? descending(
                    poolValue(a.quantities, a.liquidity),
                    poolValue(b.quantities, b.liquidity),
                  )
                : a.closeTime - b.closeTime,
          );
  const shown = browsing
    ? listed.filter((market) => market !== featured)
    : listed;

  return (
    <>
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-4 px-[18px] pb-28 md:gap-7 md:px-10 md:pt-9 md:pb-12">
        <Search className="h-11 border border-line bg-paper md:hidden" />

        {markets.length === 0 && status === "loading" ? (
          <MarketsSkeleton />
        ) : markets.length === 0 ? (
          <p role="status" className="py-24 text-center text-slate">
            {status === "error"
              ? "Couldn’t reach Solana devnet. Reload to try again."
              : "No markets yet."}
          </p>
        ) : (
          <>
            {browsing && featured && (
              <section className="grid gap-6 max-md:order-2 md:grid-cols-[1fr_320px] xl:grid-cols-[1fr_380px]">
                <FeaturedMarket
                  market={featured}
                  history={histories[featured.address]}
                  now={now}
                />
                <EndingSoon
                  markets={open.filter((m) => m !== featured).slice(0, 5)}
                  now={now}
                />
              </section>
            )}

            <div className="flex items-center justify-between gap-4 max-md:order-1">
              <div className="flex gap-1.5 overflow-x-auto max-md:-mx-[18px] max-md:px-[18px]">
                {["Trending", ...categories, "Ending soon", "New"].map(
                  (name) => (
                    <button
                      key={name}
                      className="tab"
                      aria-pressed={!query && tab === name}
                      onClick={() => setTab(name)}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
              {tab !== "Ending soon" && tab !== "New" && (
                <label className="relative flex items-center gap-2 text-sm whitespace-nowrap text-slate max-md:hidden">
                  Sort by
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value as Sort)}
                    className="appearance-none bg-transparent pr-6 font-semibold text-ink"
                  >
                    {sorts.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                  <Icon
                    name="down"
                    size={14}
                    weight={2.2}
                    className="pointer-events-none absolute right-0"
                  />
                </label>
              )}
            </div>

            {shown.length === 0 && !browsing && (
              <p className="py-16 text-center text-slate max-md:order-3">
                No markets match{query ? ` “${search.trim()}”` : ""}.
              </p>
            )}
            <section className="grid gap-5 max-md:hidden md:grid-cols-2 xl:grid-cols-3">
              {shown.map((market) => (
                <MarketCard
                  key={market.address}
                  market={market}
                  history={histories[market.address]}
                />
              ))}
            </section>
            <section className="order-3 grid gap-3 md:hidden">
              {shown.map((market) => (
                <CompactCard
                  key={market.address}
                  market={market}
                  history={histories[market.address]}
                />
              ))}
            </section>
          </>
        )}
      </main>
      <TabBar />
    </>
  );
}
