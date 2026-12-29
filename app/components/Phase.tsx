import { formatShortDateTime } from "@/lib/format";
import type { Market } from "@/lib/markets";
import type { MarketEvent, Phase, Resolution } from "@/lib/resolution";

import { Icon } from "./Icon";
import { answerName } from "./Outcome";

const amber = "!bg-amber-soft !text-amber";
const chips: Record<Phase, [text: string, colors: string]> = {
  trading: ["Trading open", "!bg-ok-soft !text-ok"],
  closed: ["Needs an answer", amber],
  challenge: ["Challenge window open", amber],
  undisputed: ["Ready to finalize", "!bg-yes-soft !text-yes-ink"],
  disputed: ["Disputed, arbiter reviewing", "!bg-no-soft !text-no-ink"],
  expired: ["No ruling, refunds ready", amber],
  ruled: ["Arbiter has ruled", "!bg-yes-soft !text-yes-ink"],
  final: ["Final", "!bg-ok-soft !text-ok"],
  cancelled: ["Invalid, refunds open", ""],
};

export function PhaseChip({ market, phase }: { market: Market; phase: Phase }) {
  const [text, colors] = chips[phase];
  return (
    <span className={`chip ${colors}`}>
      <span className="size-1.5 rounded-full bg-current" />
      {text}
      {phase === "final" && `: ${answerName(market, market.answer!)}`}
    </span>
  );
}

type Tone = "amber" | "red" | "blue";
type StepView = [label: string, detail: string];

/** The five steps from closing to paying out, as far as a market has come. */
function steps(
  market: Market,
  phase: Phase,
  resolution: Resolution | undefined,
  events: readonly MarketEvent[],
): { views: StepView[]; now: number; tone: Tone } {
  const proposal = resolution?.proposal;
  const dispute = resolution?.dispute;
  const ended = events.find(
    ({ kind }) => kind === "finalized" || kind === "cancelled",
  );
  const closed: StepView = ["Closed", formatShortDateTime(market.closeTime)];
  const proposed: StepView = [
    "Proposed",
    proposal ? formatShortDateTime(proposal.proposedAt) : "",
  ];
  const challenged: StepView = dispute
    ? ["Disputed", formatShortDateTime(dispute.createdAt)]
    : ["Challenge", "No disputes"];
  const redeem: StepView = ["Redeem", "Winners claim USDC"];

  switch (phase) {
    case "trading":
      return {
        views: [
          ["Trading", `Closes ${formatShortDateTime(market.closeTime)}`],
          ["Proposed", "Anyone can propose"],
          ["Challenge", "Anyone can dispute"],
          ["Final", "If nobody disputes"],
          redeem,
        ],
        now: 0,
        tone: "blue",
      };
    case "closed":
      return {
        views: [
          closed,
          ["Proposal", "Waiting for one"],
          ["Challenge", "Anyone can dispute"],
          ["Final", "If nobody disputes"],
          redeem,
        ],
        now: 1,
        tone: "amber",
      };
    case "challenge":
      return {
        views: [
          closed,
          proposed,
          ["Challenge", `Ends ${formatShortDateTime(proposal!.deadline)}`],
          ["Final", "If nobody disputes"],
          redeem,
        ],
        now: 2,
        tone: "amber",
      };
    case "disputed":
      return {
        views: [closed, proposed, challenged, ["Final", "After the ruling"], redeem],
        now: 2,
        tone: "red",
      };
    case "undisputed":
    case "expired":
    case "ruled":
      return {
        views: [
          closed,
          proposed,
          challenged,
          [
            "Final",
            phase === "expired" ? "No ruling in time" : "Ready to record",
          ],
          redeem,
        ],
        now: 3,
        tone: "blue",
      };
    case "final":
    case "cancelled":
      return {
        views: [
          closed,
          proposed,
          challenged,
          [
            phase === "final" ? "Final" : "Invalid",
            ended ? formatShortDateTime(ended.time) : "",
          ],
          ["Redeem", "Open now"],
        ],
        now: 4,
        tone: "blue",
      };
  }
}

const tones: Record<Tone, { bullet: string; dot: string; text: string }> = {
  amber: {
    bullet: "border-amber bg-amber-soft shadow-[0_0_0_5px_rgb(183_121_31/0.12)]",
    dot: "bg-amber",
    text: "text-amber",
  },
  red: {
    bullet: "border-no bg-no-soft shadow-[0_0_0_5px_rgb(207_59_104/0.12)]",
    dot: "bg-no",
    text: "text-no-ink",
  },
  blue: {
    bullet: "border-yes bg-yes-soft shadow-[0_0_0_5px_rgb(46_75_245/0.12)]",
    dot: "bg-yes",
    text: "text-yes-ink",
  },
};

export function Stepper(props: {
  market: Market;
  phase: Phase;
  resolution: Resolution | undefined;
  events: readonly MarketEvent[];
}) {
  const { market, phase, resolution, events } = props;
  const { views, now, tone } = steps(market, phase, resolution, events);
  const colors = tones[tone];
  return (
    <section
      aria-label="Progress"
      className="panel px-4 py-5 md:px-8 md:py-7"
    >
      <ol className="relative grid grid-cols-5">
        <span
          aria-hidden
          className="absolute top-[15px] right-[calc(20%-16px)] left-4 h-0.5 bg-line"
        />
        <span
          aria-hidden
          className="absolute top-[15px] left-4 h-0.5 bg-ink"
          style={{
            width:
              now === 4 ? "80%" : now === 0 ? 0 : `calc(${now * 20 + 10}% - 16px)`,
          }}
        />
        {views.map(([label, detail], index) => (
          <li
            key={index}
            aria-current={index === now ? "step" : undefined}
            className="relative grid content-start gap-1 md:pr-3"
          >
            <span
              className={`mb-1.5 grid size-8 place-items-center rounded-full border-2 text-[13px] font-bold md:mb-3 ${
                index < now
                  ? "border-ink bg-ink text-white"
                  : index === now
                    ? colors.bullet
                    : "border-line bg-paper text-faint"
              }`}
            >
              {index < now ? (
                <Icon name="check" size={14} weight={3} />
              ) : index === now ? (
                <span className={`size-2.5 rounded-full ${colors.dot}`} />
              ) : (
                index + 1
              )}
            </span>
            <b
              className={`text-xs md:text-[15px] ${
                index === now
                  ? `font-semibold ${colors.text}`
                  : index < now
                    ? "font-semibold"
                    : "font-medium text-slate"
              }`}
            >
              {label}
            </b>
            <span
              className={`text-[13px] text-slate ${index === now ? "max-md:sr-only" : "max-md:hidden"}`}
            >
              {detail}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
