import type { Market } from "@/lib/markets";
import type { Answer } from "@/lib/resolution";

/** Red is only for the second side of a two-sided market. */
export const isNo = (market: Market, answer: Answer) =>
  market.quantities.length === 2 && answer === 1;

export const answerName = (market: Market, answer: Answer) =>
  answer === "invalid" ? "Invalid" : market.metadata.outcomes[answer];

export const answerColor = (market: Market, answer: Answer) =>
  answer === "invalid"
    ? "text-ink"
    : isNo(market, answer)
      ? "text-no"
      : "text-yes";

export function OutcomeChip({
  market,
  answer,
}: {
  market: Market;
  answer: Answer;
}) {
  const color =
    answer === "invalid"
      ? ""
      : isNo(market, answer)
        ? "!bg-no-soft !text-no-ink"
        : "!bg-yes-soft !text-yes-ink";
  return (
    <span className={`chip max-w-full !text-[13px] !font-semibold ${color}`}>
      <span className="truncate">{answerName(market, answer)}</span>
    </span>
  );
}
