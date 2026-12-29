import { tradeFee } from "./lmsr.ts";
import type { Market } from "./markets.ts";

/**
 * How a market gets from closed to paid out. The rules are the program's, in
 * `programs/foresight/src/state/market.rs`; this says where a market stands and
 * what comes next.
 */

/** The index of the winning outcome, or that the question has no answer. */
export type Answer = number | "invalid";

/** Times are Unix seconds; addresses are base58. */
export type Proposal = {
  proposer: string;
  outcome: number;
  proposedAt: number;
  /** Disputable strictly before this, final from it on. */
  deadline: number;
};
export type Dispute = {
  disputer: string;
  createdAt: number;
  /** The arbiter can rule strictly before this. */
  rulingDeadline: number;
};
export type Resolution = { proposal: Proposal | null; dispute: Dispute | null };

export type Phase =
  | "trading"
  /** Waiting for a proposal, even if nobody has closed it on chain yet. */
  | "closed"
  /** Proposed, and can still be disputed. */
  | "challenge"
  /** The window ended without a dispute; `finalize` makes it official. */
  | "undisputed"
  | "disputed"
  /** The arbiter ran out of time. */
  | "expired"
  /** The arbiter has ruled; one more step makes it official. */
  | "ruled"
  | "final"
  | "cancelled";

/** Undefined until the proposal or dispute that decides it is loaded. */
export function phaseOf(
  market: Pick<Market, "status" | "closeTime">,
  resolution: Resolution | undefined,
  now: number,
): Phase | undefined {
  switch (market.status) {
    case "open":
      return now < market.closeTime ? "trading" : "closed";
    case "closed":
      return "closed";
    case "proposed": {
      const deadline = resolution?.proposal?.deadline;
      if (deadline === undefined) return undefined;
      return now < deadline ? "challenge" : "undisputed";
    }
    case "disputed": {
      const deadline = resolution?.dispute?.rulingDeadline;
      if (deadline === undefined) return undefined;
      return now < deadline ? "disputed" : "expired";
    }
    case "settled":
      return "ruled";
    case "resolved":
      return "final";
    case "cancelled":
      return "cancelled";
  }
}

/** Instructions still needed before holders can redeem. Anyone can send them. */
export type Step = "finalize" | "expire" | "cancel";

/**
 * The answer that can no longer change, and what makes it official. Null while
 * it can still change.
 */
export function settledAnswer(
  market: Pick<Market, "answer">,
  resolution: Resolution | undefined,
  phase: Phase | undefined,
): { answer: Answer; steps: Step[] } | null {
  switch (phase) {
    case "undisputed":
      return { answer: resolution!.proposal!.outcome, steps: ["finalize"] };
    case "expired":
      return { answer: "invalid", steps: ["expire", "cancel"] };
    case "ruled":
      return market.answer === null
        ? null
        : {
            answer: market.answer,
            steps: [market.answer === "invalid" ? "cancel" : "finalize"],
          };
    case "final":
    case "cancelled":
      return market.answer === null
        ? null
        : { answer: market.answer, steps: [] };
    default:
      return null;
  }
}

/** What redeeming pays. An invalid market pays every share `1/n`. */
export function payout(
  outcomes: number,
  answer: Answer,
  outcome: number,
  amount: bigint,
): bigint {
  if (answer === "invalid") return amount / BigInt(outcomes);
  return answer === outcome ? amount : 0n;
}

/** The most the vault still has to pay holders. The rest is the creator's. */
export function owed(quantities: readonly bigint[], answer: Answer): bigint {
  return answer === "invalid"
    ? quantities.reduce((a, b) => a + b, 0n) / BigInt(quantities.length)
    : quantities[answer];
}

/** What the winner of a dispute gains on top of their own bond. */
export const disputeGain = (bond: bigint, feeBps: number) =>
  bond - tradeFee(bond, feeBps);

/** Something that happened to a market other than a trade. */
export type MarketEvent = {
  kind:
    | "created"
    | "closed"
    | "proposed"
    | "disputed"
    | "settled"
    | "expired"
    | "finalized"
    | "cancelled"
    | "redeemed"
    | "withdrawn";
  signature: string;
  time: number;
  /** Who did it, where the program records it. */
  actor?: string;
  answer?: Answer;
  /** The liquidity depth, a bond, shares redeemed or liquidity withdrawn. */
  amount?: bigint;
  /** Collateral paid for redeemed shares. */
  payout?: bigint;
};

const eventFor: Partial<Record<Market["status"], MarketEvent["kind"][]>> = {
  closed: ["closed"],
  proposed: ["proposed"],
  disputed: ["disputed"],
  settled: ["settled", "expired"],
  resolved: ["finalized"],
  cancelled: ["cancelled"],
};

/** Whether the event that led to the market's status has been read. */
export function showsStatus(
  events: readonly MarketEvent[],
  status: Market["status"],
): boolean {
  const kinds = eventFor[status];
  return !kinds || events.some(({ kind }) => kinds.includes(kind));
}
