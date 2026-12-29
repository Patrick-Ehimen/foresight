import { encodeMetadata, type Metadata } from "./metadata.ts";

/** The create form's rules. Limits on amounts and times are the program's. */

export const CATEGORIES = [
  "Crypto",
  "Sports",
  "Politics",
  "Economy",
  "Culture",
  "Science",
];
export const MAX_QUESTION = 120;
export const MAX_OUTCOME = 40;
export const MIN_OUTCOMES = 2;
export const MAX_OUTCOMES = 8;

/** Liquidity depths on offer, in whole tokens. The program allows up to 1M. */
export const DEPTHS = [
  10, 20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000,
  100_000,
];

const MINUTE = 60;
const YEAR = 365 * 86_400;
/** The program needs a minute; the rest is time to review and sign. */
const MIN_DURATION = 5 * MINUTE;

export type Draft = {
  question: string;
  outcomes: string[];
  category: string;
  /** From date and time inputs, meant as UTC. */
  date: string;
  time: string;
  rules: string;
  source: string;
};

export type Field = "question" | "outcomes" | "close" | "rules" | "source";

/** Unix seconds, or NaN if it isn't complete. */
export const closeTimeOf = ({ date, time }: Draft) =>
  Date.parse(`${date}T${time}Z`) / 1000;

export const metadataOf = (draft: Draft): Metadata => ({
  question: draft.question.trim(),
  description: draft.rules.trim(),
  category: draft.category,
  outcomes: draft.outcomes.map((outcome) => outcome.trim()),
  source: draft.source.trim(),
});

/**
 * How much text fits, in bytes. The text shares a transaction of at most 1,232
 * bytes with the instruction that creates the market, which needs one 32-byte
 * address and one index per outcome. Leaves some room for wallets that add a
 * priority fee.
 */
export const textLimit = (outcomes: number) => 1_232 - 535 - 60 - 33 * outcomes;

/** How many bytes too long the text is; zero or less if it fits. */
export const textExcess = (draft: Draft) =>
  encodeMetadata(metadataOf(draft)).length - textLimit(draft.outcomes.length);

/** What has to change before the market can be created, by field. */
export function draftProblems(
  draft: Draft,
  now: number,
): Partial<Record<Field, string>> {
  const { question, outcomes, description, source } = metadataOf(draft);
  const problems: Partial<Record<Field, string>> = {};
  if (!question) problems.question = "Write the question.";
  else if (question.length > MAX_QUESTION) {
    problems.question = `Keep the question under ${MAX_QUESTION} characters.`;
  }

  if (outcomes.some((outcome) => !outcome)) {
    problems.outcomes = "Name every outcome.";
  } else if (
    new Set(outcomes.map((outcome) => outcome.toLowerCase())).size <
    outcomes.length
  ) {
    problems.outcomes = "Give every outcome a different name.";
  }

  const left = closeTimeOf(draft) - now;
  if (Number.isNaN(left)) problems.close = "Choose a date and time.";
  else if (left < MIN_DURATION) {
    problems.close = "Choose a time at least 5 minutes from now.";
  } else if (left > YEAR) {
    problems.close = "Choose a time within a year from now.";
  }

  const excess = textExcess(draft);
  if (!description) {
    problems.rules = "Say exactly when each outcome wins.";
  } else if (excess > 0) {
    problems.rules = `Too long to store on Solana. Shorten it by about ${excess} characters.`;
  }
  if (!source) problems.source = "Say where people can check the answer.";
  return problems;
}
