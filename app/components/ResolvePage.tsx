"use client";

import Link from "next/link";
import { useState } from "react";

import { useNow } from "@/hooks/useNow";
import {
  formatDate,
  formatShortDateTime,
  formatTimeLeft,
  formatTokens,
} from "@/lib/format";
import type { Market } from "@/lib/markets";
import {
  type Phase,
  phaseOf,
  type Resolution,
  settledAnswer,
} from "@/lib/resolution";

import { useAppState } from "./AppState";
import { TabBar } from "./Header";
import { OutcomeChip } from "./Outcome";
import { PhaseChip } from "./Phase";
import { TableSkeleton } from "./Skeleton";

const groups: Record<string, Phase[]> = {
  "Needs an answer": ["closed"],
  "In challenge": ["challenge", "undisputed"],
  Disputed: ["disputed", "expired", "ruled"],
  Final: ["final", "cancelled"],
};

const action: Record<Phase, string> = {
  trading: "View",
  closed: "Propose",
  challenge: "Review",
  undisputed: "Finalize",
  disputed: "Review",
  expired: "Finalize",
  ruled: "Finalize",
  final: "View",
  cancelled: "View",
};

type Item = {
  market: Market;
  phase: Phase;
  resolution: Resolution | undefined;
};

export function ResolvePage() {
  const { status, markets, resolutions } = useAppState();
  const now = useNow();
  const [tab, setTab] = useState("All");

  const all = markets.map((market) => {
    const resolution = resolutions[market.address];
    return { market, resolution, phase: phaseOf(market, resolution, now) };
  });
  const loading =
    (markets.length === 0 && status === "loading") ||
    all.some(({ phase }) => !phase);
  const items = all.filter((item): item is Item => !!item.phase);
  // Whatever needs someone to act comes first, in the order of the tabs.
  const order = Object.values(groups).flat();
  const ended = items
    .filter(({ phase }) => phase !== "trading")
    .sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase));
  const trading = items.filter(({ phase }) => phase === "trading");
  const shown =
    tab === "All"
      ? ended
      : ended.filter(({ phase }) => groups[tab].includes(phase));

  return (
    <>
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 px-[18px] pb-28 md:gap-7 md:px-10 md:pt-10 md:pb-12">
        <header>
          <h1 className="text-2xl font-[650] tracking-[-0.02em] md:text-[38px] md:leading-[1.1] md:tracking-[-0.03em]">
            Resolve
          </h1>
          <p className="mt-2 max-w-[62ch] text-[15.5px] text-slate">
            When trading closes, anyone can propose the answer with a bond, and
            anyone can dispute it. That’s how every market gets its result.
          </p>
        </header>

        {loading ? (
          <TableSkeleton label="Loading markets…" />
        ) : status === "error" && markets.length === 0 ? (
          <p role="status" className="py-24 text-center text-slate">
            Couldn’t reach Solana devnet. Reload to try again.
          </p>
        ) : (
          <>
            <section className="panel min-w-0">
              <div className="flex gap-1.5 overflow-x-auto px-5 py-5 md:px-6">
                {["All", ...Object.keys(groups)].map((name) => {
                  const count =
                    name === "All"
                      ? ended.length
                      : ended.filter(({ phase }) =>
                          groups[name].includes(phase),
                        ).length;
                  return (
                    <button
                      key={name}
                      className="tab"
                      aria-pressed={tab === name}
                      onClick={() => setTab(name)}
                    >
                      {name}
                      <b className="ml-2 font-semibold opacity-60">{count}</b>
                    </button>
                  );
                })}
              </div>
              {shown.length === 0 ? (
                <p className="border-t border-line px-6 py-14 text-center text-slate">
                  {ended.length === 0
                    ? "No market is waiting for a result right now."
                    : "Nothing here right now."}
                </p>
              ) : (
                <ul>
                  {shown.map((item) => (
                    <ItemRow key={item.market.address} {...item} now={now} />
                  ))}
                </ul>
              )}
            </section>
            {trading.length > 0 && (
              <section className="panel min-w-0">
                <h2 className="panel-title px-5 pt-6 pb-4 md:px-6">
                  Closing next
                </h2>
                <ul>
                  {trading.map((item) => (
                    <ItemRow key={item.market.address} {...item} now={now} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      <TabBar />
    </>
  );
}

function ItemRow({ market, phase, resolution, now }: Item & { now: number }) {
  const settled = settledAnswer(market, resolution, phase);
  const answer = settled?.answer ?? resolution?.proposal?.outcome;
  const when = {
    trading: formatTimeLeft(market.closeTime - now),
    closed: `${formatTokens(market.bond)} USDC bond to propose`,
    challenge: `Final ${formatShortDateTime(resolution?.proposal?.deadline ?? 0)} UTC`,
    undisputed: "Nobody disputed",
    disputed: `Ruling by ${formatShortDateTime(resolution?.dispute?.rulingDeadline ?? 0)} UTC`,
    expired: "The arbiter didn’t rule in time",
    ruled: "The arbiter has ruled",
    final: "Redeeming is open",
    cancelled: "Refunds are open",
  }[phase];
  return (
    <li className="border-t border-line">
      <Link
        href={`/resolve/${market.address}`}
        className="group grid items-center gap-x-4 gap-y-3 px-5 py-[18px] text-[14.5px] md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1.3fr)_110px] md:px-6"
      >
        <span className="grid gap-[3px]">
          <b className="leading-[1.3] font-semibold group-hover:text-yes">
            {market.metadata.question}
          </b>
          <span className="text-[12.5px] text-slate">
            {phase === "trading" ? "Closes" : "Closed"}{" "}
            {formatDate(market.closeTime)}
          </span>
        </span>
        <span>
          <PhaseChip market={market} phase={phase} />
        </span>
        <span className={answer === undefined ? "max-md:hidden" : "min-w-0"}>
          {answer !== undefined && (
            <OutcomeChip market={market} answer={answer} />
          )}
        </span>
        <span className="text-[13.5px] text-slate">{when}</span>
        <span className="btn btn-ghost !h-9 !text-[13.5px] max-md:hidden">
          {action[phase]}
        </span>
      </Link>
    </li>
  );
}
