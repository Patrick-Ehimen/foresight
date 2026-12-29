import type { Connection, PublicKey } from "@solana/web3.js";

/**
 * Question text. A market account stores only its SHA-256 hash. The text of
 * seeded markets is served from `public/markets/<hash>.json` (see
 * `scripts/seed.sh`); for markets made in the app it is a memo in the
 * transaction that created them, so it needs no server. Wherever it comes from,
 * it only counts if it matches the hash.
 */
export type Metadata = {
  question: string;
  description: string;
  category: string;
  outcomes: string[];
  source: string;
};

/**
 * Parses metadata, or returns null if it isn't what the market's creator
 * committed to. The hash covers the exact bytes.
 */
export async function verifyMetadata(
  bytes: BufferSource,
  hash: string,
  outcomeCount: number,
): Promise<Metadata | null> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (toHex(digest) !== hash) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isMetadata(value) && value.outcomes.length === outcomeCount
      ? value
      : null;
  } catch {
    return null;
  }
}

/** The exact bytes to hash and publish: compact JSON with sorted keys. */
export function encodeMetadata(metadata: Metadata): Uint8Array<ArrayBuffer> {
  const { category, description, outcomes, question, source } = metadata;
  return new TextEncoder().encode(
    JSON.stringify({ category, description, outcomes, question, source }),
  );
}

/** Verified text doesn't change, so each is only looked up once. */
const known = new Map<string, Metadata>();

export async function rememberMetadata(
  bytes: Uint8Array<ArrayBuffer>,
  hash: string,
) {
  const { outcomes } = JSON.parse(new TextDecoder().decode(bytes));
  const metadata = await verifyMetadata(bytes, hash, outcomes.length);
  if (metadata) known.set(hash, metadata);
}

/** Null if there is no text for this hash, or it fails verification. */
export async function findMetadata(
  connection: Connection,
  market: PublicKey,
  hash: string,
  outcomeCount: number,
): Promise<Metadata | null> {
  const found =
    known.get(hash) ??
    (await fetchFile(hash, outcomeCount)) ??
    (await readMemo(connection, market, hash, outcomeCount));
  if (found) known.set(hash, found);
  return found;
}

async function fetchFile(hash: string, outcomeCount: number) {
  const response = await fetch(`/markets/${hash}.json`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Question text: HTTP ${response.status}`);
  return verifyMetadata(await response.arrayBuffer(), hash, outcomeCount);
}

const PAGE = 1_000;
const MAX_PAGES = 10;

/** Looks for the text in memos, starting from the market's first transactions. */
async function readMemo(
  connection: Connection,
  market: PublicKey,
  hash: string,
  outcomeCount: number,
) {
  let before: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const signatures = await connection.getSignaturesForAddress(
      market,
      { limit: PAGE, before },
      "confirmed",
    );
    for (const { memo } of signatures.toReversed()) {
      const text = memo && memoText(memo);
      if (!text) continue;
      const bytes = new TextEncoder().encode(text);
      const metadata = await verifyMetadata(bytes, hash, outcomeCount);
      if (metadata) return metadata;
    }
    if (signatures.length < PAGE) break;
    before = signatures.at(-1)!.signature;
  }
  return null;
}

/** RPCs put the length in front: `[12] some memo...`. */
export const memoText = (memo: string) => memo.replace(/^\[\d+\] /, "");

export function toHex(bytes: Iterable<number>): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Anyone can create a market, so matching the hash doesn't make it well formed. */
function isMetadata(value: unknown): value is Metadata {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return (
    ["question", "description", "category", "source"].every(
      (key) => typeof fields[key] === "string",
    ) &&
    isLabel(fields.question, 200) &&
    Array.isArray(fields.outcomes) &&
    fields.outcomes.every((outcome) => isLabel(outcome, 60))
  );
}

const isLabel = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;
