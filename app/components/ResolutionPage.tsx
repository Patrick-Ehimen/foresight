"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { useSeconds } from "@/hooks/useNow";
import { RPC_URL } from "@/lib/deployment";
import {
  formatDateTime,
  formatShortDateTime,
  formatTokens,
  formatUsdCompact,
  formatWindow,
  shortAddress,
} from "@/lib/format";
import type { LoadedHistory } from "@/lib/history";
import type { Market } from "@/lib/markets";
import { volume } from "@/lib/position";
import {
  disputeGain,
  type MarketEvent,
  type Phase,
  phaseOf,
  type Resolution,
  settledAnswer,
} from "@/lib/resolution";
import { explorerUrl } from "@/lib/trade";

import { useAppState } from "./AppState";
import { Icon } from "./Icon";
import { marketPercents } from "./MarketCard";
import { answerColor, answerName } from "./Outcome";
import { PhaseChip, Stepper } from "./Phase";
import {
  CreatorBox,
  DisputeBox,
  FinalizeBox,
  ProposeBox,
  RulingBox,
  SharesBox,
} from "./ResolutionActions";
import { ResolutionSkeleton, TradesSkeleton } from "./Skeleton";

export function ResolutionPage({ address }: { address: string }) {
  const { status, markets, histories, resolutions } = useAppState();
  const now = useSeconds();
  const market = markets.find((market) => market.address === address);
  const resolution = resolutions[address];
  const phase = market && phaseOf(market, resolution, now);
  if (!market && status !== "loading") {
    return (
      <p role="status" className="py-24 text-center text-slate">
        {status === "error"
          ? "Couldn’t reach Solana devnet. Reload to try again."
          : "This market doesn’t exist."}
      </p>
    );
  }
  // The proposal decides most of the page, so wait for it too.
  if (!market || !phase) return <ResolutionSkeleton />;
  return (
    <Detail
      market={market}
      phase={phase}
      resolution={resolution}
      history={histories[address]}
      now={now}
    />
  );
}

type Props = {
  market: Market;
  phase: Phase;
  resolution: Resolution | undefined;
  history: LoadedHistory;
  now: number;
};

function Detail({ market, phase, resolution, history, now }: Props) {
  const { publicKey } = useWallet();
  const { config } = useAppState();
  const { metadata } = market;
  const settled = settledAnswer(market, resolution, phase);
  const arbiter = !!config && !!publicKey?.equals(config.admin);

  return (
    <main className="mx-auto grid max-w-[1440px] grid-cols-1 items-start gap-x-7 gap-y-4 px-[18px] pb-28 md:gap-y-6 md:px-10 md:pt-7 md:pb-12 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_auto_1fr]">
      <nav className="col-span-full flex gap-2 text-sm text-slate">
        <Link
          href="/resolve"
          aria-label="Back to all results"
          className="grid size-10 place-items-center rounded-full border border-line bg-paper text-ink md:hidden"
        >
          <Icon name="back" size={18} weight={2.2} />
        </Link>
        <span className="flex min-w-0 gap-2 max-md:hidden">
          <Link href="/resolve" className="hover:text-ink">
            Resolve
          </Link>
          /<b className="truncate font-medium text-ink">{metadata.question}</b>
        </span>
      </nav>

      <div className="grid min-w-0 gap-4 md:gap-6">
        <section>
          <div className="flex flex-wrap gap-2">
            <span className="chip border border-line !bg-paper">
              {metadata.category}
            </span>
            <PhaseChip market={market} phase={phase} />
          </div>
          <h1 className="mt-2 text-[23px] leading-[1.18] font-[650] tracking-[-0.025em] md:mt-3.5 md:max-w-[24ch] md:text-[38px] md:leading-[1.1] md:tracking-[-0.03em]">
            <Link href={`/market/${market.address}`}>{metadata.question}</Link>
          </h1>
        </section>
        <Stepper
          market={market}
          phase={phase}
          resolution={resolution}
          events={history?.events ?? []}
        />
        <AnswerPanel
          market={market}
          phase={phase}
          resolution={resolution}
          history={history}
          now={now}
        />
      </div>

      <aside className="grid min-w-0 gap-4 md:gap-6 lg:row-span-2">
        <SharesBox market={market} phase={phase} settled={settled} />
        {phase === "closed" && <ProposeBox market={market} />}
        {phase === "challenge" && (
          <DisputeBox market={market} proposal={resolution!.proposal!} />
        )}
        {phase === "disputed" && arbiter && (
          <RulingBox market={market} resolution={resolution!} />
        )}
        {phase === "disputed" && <NextBox market={market} />}
        {settled && settled.steps.length > 0 && (
          <FinalizeBox
            market={market}
            phase={phase}
            resolution={resolution}
            {...settled}
          />
        )}
        {(phase === "final" || phase === "cancelled") &&
          publicKey?.equals(market.creator) && (
            <CreatorBox market={market} answer={market.answer!} />
          )}
      </aside>

      <HistoryPanel market={market} history={history} />
    </main>
  );
}

function AnswerPanel({ market, phase, resolution, history, now }: Props) {
  const { config } = useAppState();
  const { metadata } = market;
  const proposal = resolution?.proposal;
  const dispute = resolution?.dispute;
  const settled = settledAnswer(market, resolution, phase);
  const bond = `${formatTokens(market.bond)} USDC`;
  const proposer = proposal && shortAddress(proposal.proposer);
  const ended = history?.events.find(
    ({ kind }) => kind === "finalized" || kind === "cancelled",
  );

  const answer = settled?.answer ?? proposal?.outcome;
  const percents = marketPercents(market);
  const top = percents.indexOf(Math.max(...percents));
  const binary = percents.length === 2;

  let left: ReactNode;
  if (answer === undefined) {
    left = (
      <Big
        label={phase === "trading" ? "Most likely answer" : "Last price before closing"}
        text={`${percents[top]}%`}
        color={answerColor(market, top)}
      >
        chance of {metadata.outcomes[top]}
      </Big>
    );
  } else {
    left = (
      <Big
        label={
          phase === "final" || phase === "cancelled"
            ? "Final answer"
            : phase === "ruled"
              ? "The arbiter’s answer"
              : phase === "expired"
                ? "Result"
                : "Proposed answer"
        }
        text={answerName(market, answer)}
        color={answerColor(market, answer)}
      >
        {answer === "invalid"
          ? "The question has no right answer. Every share pays an equal part of $1.00."
          : metadata.description}
      </Big>
    );
  }

  const right: Record<Phase, ReactNode> = {
    trading: (
      <Clock
        label="Trading closes in"
        end={market.closeTime}
        now={now}
        note="After that, anyone can propose the answer by posting a bond."
      />
    ),
    closed: (
      <Notes label="How to decide">
        <p>{metadata.description}</p>
        <p className="mt-3 text-slate">
          Source <b className="font-semibold text-ink">{metadata.source}</b>
        </p>
      </Notes>
    ),
    challenge: proposal && (
      <Clock
        label="Becomes final in"
        end={proposal.deadline}
        start={proposal.proposedAt}
        now={now}
        note={`If nobody disputes before the window ends, ${answerName(market, proposal.outcome)} becomes the final result and winners can redeem.`}
      />
    ),
    disputed: proposal && (
      // A dispute only says the answer is wrong. With two outcomes that
      // leaves one other.
      <Big
        label={binary ? "The disputer’s side" : "The dispute"}
        text={
          binary
            ? answerName(market, 1 - proposal.outcome)
            : `Not ${answerName(market, proposal.outcome)}`
        }
        color={binary ? answerColor(market, 1 - proposal.outcome) : "text-no"}
      >
        {dispute && shortAddress(dispute.disputer)} says{" "}
        {answerName(market, proposal.outcome)} is wrong. The arbiter decides what
        the right answer is.
      </Big>
    ),
    undisputed: proposal && (
      <Moment
        label="Challenge window ended"
        time={proposal.deadline}
        note="Nobody disputed the answer, so it can’t change anymore. Anyone can record it."
      />
    ),
    expired: dispute && (
      <Moment
        label="Ruling deadline passed"
        time={dispute.rulingDeadline}
        note="The arbiter didn’t rule in time. Both bonds go back, and every share pays out equally."
      />
    ),
    ruled: (
      <Notes label="What’s left">
        <p>The bonds are paid. Anyone can record the result.</p>
      </Notes>
    ),
    final: (
      <Moment
        label="Final since"
        time={ended?.time}
        note={`${dispute ? "The arbiter settled the dispute." : `Nobody disputed during the ${formatWindow(market.disputeWindow)} window.`} Each ${answerName(market, market.answer ?? 0)} share now redeems for $1.00 in USDC.`}
      />
    ),
    cancelled: (
      <Moment
        label="Refunds open since"
        time={ended?.time}
        note={`Each share of any outcome redeems for $1.00 ÷ ${market.quantities.length} in USDC.`}
      />
    ),
  };

  const arbiter = config ? shortAddress(config.admin.toBase58()) : "–";
  let facts: [ReactNode, string][];
  if (phase === "disputed" || phase === "expired") {
    facts = [
      [proposer, `Proposer, ${bond} bond`],
      [dispute && shortAddress(dispute.disputer), `Disputer, ${bond} bond`],
      [arbiter, "Arbiter"],
      [
        dispute && `By ${formatShortDateTime(dispute.rulingDeadline)}`,
        "Ruling due",
      ],
    ];
  } else if (phase === "trading" || phase === "closed") {
    facts = [
      [bond, "Bond to propose"],
      [formatWindow(market.disputeWindow), "Challenge window"],
      [arbiter, "Arbiter, if disputed"],
      [metadata.source, "Source"],
    ];
  } else {
    facts = [
      [proposer, "Proposed by"],
      phase === "final" && !dispute
        ? [bond, "Bond returned to proposer"]
        : [bond, "Proposer’s bond"],
      phase === "final"
        ? ["$1.00", "Per winning share"]
        : [formatWindow(market.disputeWindow), "Challenge window"],
      [metadata.source, "Source"],
    ];
  }

  return (
    <section className="panel grid gap-6 p-5 md:grid-cols-2 md:gap-8 md:p-8">
      {left}
      <div className="flex flex-col justify-between border-line max-md:border-t max-md:pt-6 md:border-l md:pl-8">
        {right[phase]}
      </div>
      <dl className="col-span-full grid grid-cols-2 gap-4 border-t border-line pt-6 text-[13.5px] text-slate md:grid-cols-4">
        {facts.map(([value, label], index) => (
          <div key={index} className="flex min-w-0 flex-col-reverse justify-end">
            <dt>{label}</dt>
            <dd className="text-[15px] font-semibold break-words text-ink">
              {value ?? "–"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Big({
  label,
  text,
  color,
  children,
}: {
  label: string;
  text: string;
  color: string;
  children: ReactNode;
}) {
  // Outcome names can be long; "Yes" and "No" are the mockup's size.
  const size =
    text.length > 14
      ? "text-[40px] md:text-[48px]"
      : text.length > 6
        ? "text-[56px] md:text-[72px]"
        : "text-[84px] md:text-[120px]";
  return (
    <div className="min-w-0">
      <span className="text-[13px] text-slate">{label}</span>
      <div className={`num mt-1.5 break-words ${size} ${color}`}>{text}</div>
      <p className="mt-2.5 max-w-[38ch] text-[15px] break-words text-slate">
        {children}
      </p>
    </div>
  );
}

function Notes({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 text-[14.5px] leading-[1.55] break-words text-body">
      <span className="mb-2 block text-[13px] text-slate">{label}</span>
      {children}
    </div>
  );
}

function Moment({
  label,
  time,
  note,
}: {
  label: string;
  time: number | undefined;
  note: string;
}) {
  return (
    <>
      <div>
        <span className="text-[13px] text-slate">{label}</span>
        <div className="num mt-2.5 text-[48px] md:text-[64px]">
          {time ? formatShortDateTime(time) : "–"}
        </div>
      </div>
      <p className="mt-4 text-[13px] text-slate">{note}</p>
    </>
  );
}

function Clock({
  label,
  end,
  start,
  now,
  note,
}: {
  label: string;
  end: number;
  /** With a start, a bar shows how much of the time has passed. */
  start?: number;
  now: number;
  note: string;
}) {
  const left = Math.max(0, end - now);
  const days = Math.floor(left / 86_400);
  const parts: [number, string][] = [
    [days, "d"],
    [Math.floor(left / 3_600) % 24, "h"],
    [Math.floor(left / 60) % 60, "m"],
    [left % 60, "s"],
  ];
  // Three units at a time: seconds don't matter with days to go.
  const shown = days > 0 ? parts.slice(0, 3) : parts.slice(1);
  return (
    <>
      <div>
        <span className="text-[13px] text-slate">{label}</span>
        <div
          role="timer"
          aria-label={`${label} ${shown.map(([n, unit]) => `${n}${unit}`).join(" ")}`}
          title={formatDateTime(end)}
          className="num mt-2.5 flex gap-3 text-[52px] tracking-normal md:text-[64px] xl:text-[76px]"
        >
          {shown.map(([count, unit], index) => (
            <span key={unit}>
              {index === 0 ? count : String(count).padStart(2, "0")}
              <small className="mx-0.5 text-[0.5em] font-semibold text-faint">
                {unit}
              </small>
            </span>
          ))}
        </div>
        {start !== undefined && (
          <div className="mt-[18px] h-1.5 overflow-hidden rounded-[3px] bg-fog">
            <div
              className="h-full rounded-[3px] bg-amber"
              style={{
                width: `${Math.min(100, ((now - start) / (end - start)) * 100)}%`,
              }}
            />
          </div>
        )}
      </div>
      <p className="mt-4 text-[13px] text-slate">{note}</p>
    </>
  );
}

function NextBox({ market }: { market: Market }) {
  const total = market.bond + disputeGain(market.bond, market.feeBps);
  return (
    <section className="panel grid gap-4 p-6">
      <h2 className="panel-title">What happens next</h2>
      <ol className="grid gap-3.5 text-sm leading-normal text-body">
        {[
          "The arbiter checks the question’s rules and source. Trading stays closed.",
          `The side the arbiter agrees with gets its bond back plus the other bond, minus a ${market.feeBps / 100}% fee: ${formatTokens(total)} USDC in total.`,
          "The arbiter’s answer becomes final right away, with no second challenge window.",
          "Holders of the winning outcome can redeem. If the arbiter calls the question invalid, both bonds go back and every share pays equally.",
        ].map((text, index) => (
          <li key={index} className="grid grid-cols-[26px_1fr] gap-3">
            <span className="grid size-[26px] place-items-center rounded-full bg-fog text-[12.5px] font-bold text-ink">
              {index + 1}
            </span>
            {text}
          </li>
        ))}
      </ol>
    </section>
  );
}

function describe(
  { kind, actor, answer, amount, payout }: MarketEvent,
  market: Market,
  history: NonNullable<LoadedHistory>,
): [dot: string, what: string, detail: string] {
  const who = actor ? shortAddress(actor) : "";
  const name = answer === undefined ? "" : answerName(market, answer);
  const usdc = (value: bigint | undefined) =>
    `${formatTokens(value ?? 0n)} USDC`;
  switch (kind) {
    case "created":
      return ["bg-ink", "Market created", `by ${who} with ${usdc(amount)} liquidity`];
    case "closed": {
      const last = history.trades.at(-1)?.prices;
      const chance = last
        ? Math.round(Number(last[0]) / 1e16)
        : Math.round(100 / market.quantities.length);
      return [
        "bg-ink",
        "Trading closed",
        `Final price ${chance}% ${market.metadata.outcomes[0]}, ${formatUsdCompact(volume(history.trades))}${history.truncated ? "+" : ""} volume`,
      ];
    }
    case "proposed":
      return ["bg-amber", `${who} proposed ${name}`, `with a ${usdc(amount)} bond, ${formatWindow(market.disputeWindow)} to dispute`];
    case "disputed":
      return ["bg-no", `${who} disputed`, `with a ${usdc(amount)} bond`];
    case "settled":
      return ["bg-yes", `Arbiter ruled ${name}`, `by ${who}`];
    case "expired":
      return ["bg-amber", "No ruling in time", "both bonds were returned"];
    case "finalized":
      return ["bg-ok", "Result became final", name];
    case "cancelled":
      return ["bg-ok", "Market cancelled", "every share pays equally"];
    case "redeemed":
      return ["bg-ink", `${who} redeemed ${usdc(payout)}`, `for ${name} shares`];
    case "withdrawn":
      return ["bg-ink", "Creator withdrew liquidity", usdc(amount)];
  }
}

function HistoryPanel({
  market,
  history,
}: {
  market: Market;
  history: LoadedHistory;
}) {
  return (
    <section className="panel min-w-0 px-5 pt-6 pb-2.5 md:px-6">
      <h2 className="panel-title mb-1.5">History</h2>
      {history === undefined ? (
        <TradesSkeleton />
      ) : history === null ? (
        <p className="py-6 text-sm text-slate">
          Couldn’t load the history. Reload to try again.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {history.events.toReversed().map((event, index) => {
            const [dot, what, detail] = describe(event, market, history);
            return (
              <li
                key={index}
                className="grid grid-cols-[8px_1fr_auto] items-center gap-4 py-3.5 text-sm"
              >
                <span className={`size-2 rounded-full ${dot}`} />
                <span className="min-w-0 text-slate">
                  <b className="font-semibold text-ink">{what}</b> {detail}
                </span>
                <span className="text-right text-[13px] text-faint">
                  {formatShortDateTime(event.time)}
                  <a
                    href={explorerUrl(event.signature, RPC_URL)}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-[12.5px] text-slate hover:text-ink"
                  >
                    {shortAddress(event.signature)}
                  </a>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
