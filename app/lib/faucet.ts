/** The test USDC faucet's rules, shared by the button and the server. */

const USDC = 1_000_000n;

/** What one claim gives, in base units. */
export const FAUCET_AMOUNT = 1_000n * USDC;

/** Only wallets with less than this can claim. */
export const FAUCET_BELOW = 100n * USDC;

/** Two signatures: the claimer's and the faucet's. */
export const FAUCET_FEE_LAMPORTS = 10_000;

/** Rent for the token account a first claim creates. */
export const TOKEN_ACCOUNT_RENT = 2_039_280;

/** An account that pays fees must keep at least this much. */
const MIN_WALLET_LAMPORTS = 890_880;

/** Why a claim can't go ahead, in words for the claimer, or null. */
export function claimProblem({
  lamports,
  balance,
  stock,
}: {
  /** The claimer's SOL. */
  lamports: number;
  /** The claimer's test USDC; null without a token account. */
  balance: bigint | null;
  /** What the faucet has left. */
  stock: bigint;
}): string | null {
  if ((balance ?? 0n) >= FAUCET_BELOW) {
    return "You already have 100 USDC or more. Come back when you’re running low.";
  }
  if (stock < FAUCET_AMOUNT) {
    return "The faucet has run out of test USDC. Please try again later.";
  }
  const needed =
    MIN_WALLET_LAMPORTS +
    FAUCET_FEE_LAMPORTS +
    (balance === null ? TOKEN_ACCOUNT_RENT : 0);
  if (lamports < needed) {
    return "You need a little devnet SOL first. It’s free at faucet.solana.com.";
  }
  return null;
}
