/**
 * The program's pricing math, ported from `programs/foresight/src/math`.
 *
 * It uses the same integers, constants and rounding, so a quote is exactly what
 * the program charges for the same market state. `lmsr.test.ts` checks it
 * against results from the Rust code. The reasoning and error bounds are in the
 * Rust files.
 *
 * Amounts are in base units (6 decimals). No imports, so Node can test this file
 * without a build.
 */

const ONE = 1n << 64n;
const U64_MAX = ONE - 1n;

const EXP_CUTOFF = 45n;
const EXP_MAX_ERROR = 8n;
const LN_MAX_ERROR = 10n;
const MAX_OUTCOMES = 8;
const LN_SUM_MAX_ERROR =
  2n * (BigInt(MAX_OUTCOMES - 1) * EXP_MAX_ERROR + LN_MAX_ERROR);

const LN_2 = 12_786_308_645_202_655_660n;
const SQRT_2 = 26_087_635_650_665_564_425n;
const INV_LN_2_Q63 = 13_306_513_097_844_322_491n;

/** `1 / i!`, highest power first. */
const INV_FACTORIAL = [
  2_881n,
  51_862n,
  881_658n,
  14_106_527n,
  211_597_908n,
  2_962_370_717n,
  38_510_819_324n,
  462_129_831_893n,
  5_083_428_150_824n,
  50_834_281_508_238n,
  457_508_533_574_146n,
  3_660_068_268_593_165n,
  25_620_477_880_152_155n,
  153_722_867_280_912_930n,
  768_614_336_404_564_651n,
  3_074_457_345_618_258_603n,
  9_223_372_036_854_775_808n,
  18_446_744_073_709_551_616n,
  18_446_744_073_709_551_616n,
];

/** `1 / (2i + 1)`, highest power first. */
const INV_ODD = [
  737_869_762_948_382_065n,
  802_032_351_030_850_070n,
  878_416_384_462_359_601n,
  970_881_267_037_344_822n,
  1_085_102_592_571_150_095n,
  1_229_782_938_247_303_441n,
  1_418_980_313_362_273_201n,
  1_676_976_733_973_595_601n,
  2_049_638_230_412_172_402n,
  2_635_249_153_387_078_802n,
  3_689_348_814_741_910_323n,
  6_148_914_691_236_517_205n,
  18_446_744_073_709_551_616n,
];

/** `ln(n)` for n = 2..=8, rounded up. */
const LN_CEIL = [
  12_786_308_645_202_655_660n,
  20_265_819_725_292_939_639n,
  25_572_617_290_405_311_320n,
  29_688_889_273_197_213_360n,
  33_052_128_370_495_595_299n,
  35_895_706_510_057_370_951n,
  38_358_925_935_607_966_980n,
];

/** Prices are fractions of this: 1e18 is a price of 1. */
export const PRICE_SCALE = 1_000_000_000_000_000_000n;

/** What a quote depends on. */
export type Pool = {
  /** One entry per outcome, without padding. */
  quantities: readonly bigint[];
  liquidity: bigint;
  feeBps: number;
};

export type Quote = {
  /** Outcome tokens bought or sold. */
  amount: bigint;
  /** What the pool charges or pays, before the fee. */
  collateral: bigint;
  fee: bigint;
  /** What the trader pays for a buy, or receives for a sale. */
  total: bigint;
};

const mul = (a: bigint, b: bigint) => (a * b) >> 64n;
const divCeil = (a: bigint, b: bigint) => (a + b - 1n) / b;
const max = (values: readonly bigint[]) =>
  values.reduce((a, b) => (a > b ? a : b));

function toU64(value: bigint): bigint {
  if (value > U64_MAX) throw new RangeError("Amount is too large");
  return value;
}

/** `exp(-x)` */
function expNeg(x: bigint): bigint {
  if (x >= EXP_CUTOFF * ONE) return 0n;
  const k = ((x >> 8n) * INV_LN_2_Q63) >> 119n;
  const r = x - k * LN_2;
  let sum = 0n;
  for (const coefficient of INV_FACTORIAL) sum = coefficient - mul(r, sum);
  return sum >> k;
}

/** `ln(y)` for `y` in `[1, 8]` */
function ln(y: bigint): bigint {
  let k = 0n;
  while (y >> k >= 2n * ONE) k += 1n;
  const m = y >> k;
  return m <= SQRT_2
    ? k * LN_2 + twoAtanh(m - ONE, m + ONE)
    : (k + 1n) * LN_2 - twoAtanh(2n * ONE - m, 2n * ONE + m);
}

function twoAtanh(numerator: bigint, denominator: bigint): bigint {
  const z = (numerator << 64n) / denominator;
  const zSquared = mul(z, z);
  let sum = 0n;
  for (const coefficient of INV_ODD) sum = coefficient + mul(zSquared, sum);
  return 2n * mul(z, sum);
}

/** `exp(-(max(q) - q_i) / b)` for each outcome. */
function relativeExps(
  quantities: readonly bigint[],
  liquidity: bigint,
): bigint[] {
  const largest = max(quantities);
  return quantities.map((q) => expNeg(((largest - q) << 64n) / liquidity));
}

/** The LMSR cost function in Q64.64 base units. */
function cost(quantities: readonly bigint[], liquidity: bigint): bigint {
  const sum = relativeExps(quantities, liquidity).reduce((a, b) => a + b);
  return liquidity * ln(sum) + (max(quantities) << 64n);
}

const tradeMargin = (liquidity: bigint) => liquidity * 2n * LN_SUM_MAX_ERROR;

function withChange(
  quantities: readonly bigint[],
  outcome: number,
  change: bigint,
): bigint[] {
  const before = quantities[outcome];
  if (before === undefined) throw new RangeError("No such outcome");
  const after = [...quantities];
  after[outcome] = toU64(before + change);
  return after;
}

/** Collateral to pay for `amount` tokens, rounded up. Before fees. */
export function buyCost(
  quantities: readonly bigint[],
  liquidity: bigint,
  outcome: number,
  amount: bigint,
): bigint {
  const after = withChange(quantities, outcome, amount);
  const change =
    cost(after, liquidity) +
    tradeMargin(liquidity) -
    cost(quantities, liquidity);
  return toU64(divCeil(change, ONE));
}

/** Collateral received for selling `amount` tokens, rounded down. Before fees. */
export function sellProceeds(
  quantities: readonly bigint[],
  liquidity: bigint,
  outcome: number,
  amount: bigint,
): bigint {
  if (amount > (quantities[outcome] ?? 0n)) {
    throw new RangeError("More tokens than the market has sold");
  }
  const after = withChange(quantities, outcome, -amount);
  const change =
    cost(quantities, liquidity) -
    cost(after, liquidity) -
    tradeMargin(liquidity);
  return change > 0n ? change / ONE : 0n;
}

/** Price of each outcome, scaled by `PRICE_SCALE`. For display. */
export function prices(
  quantities: readonly bigint[],
  liquidity: bigint,
): bigint[] {
  const terms = relativeExps(quantities, liquidity);
  const sum = terms.reduce((a, b) => a + b);
  return terms.map((term) => (term * PRICE_SCALE) / sum);
}

/**
 * The least collateral an open market's vault can hold: the cost function at its
 * current state. Rounding in the pool's favor makes the real balance slightly
 * higher.
 */
export function poolValue(
  quantities: readonly bigint[],
  liquidity: bigint,
): bigint {
  return cost(quantities, liquidity) / ONE;
}

/** Collateral a new market's creator must deposit. */
export function requiredDeposit(
  liquidity: bigint,
  outcomeCount: number,
): bigint {
  const factor = LN_CEIL[outcomeCount - 2];
  if (factor === undefined) throw new RangeError("Unsupported outcome count");
  return toU64(divCeil(liquidity * factor, ONE));
}

/** Protocol fee on `amount`, rounded up. */
export function tradeFee(amount: bigint, feeBps: number): bigint {
  return divCeil(amount * BigInt(feeBps), 10_000n);
}

/** Quotes buying exactly `amount` tokens. */
export function quoteBuy(pool: Pool, outcome: number, amount: bigint): Quote {
  if (amount <= 0n) throw new RangeError("Amount must be positive");
  const collateral = buyCost(pool.quantities, pool.liquidity, outcome, amount);
  const fee = tradeFee(collateral, pool.feeBps);
  return { amount, collateral, fee, total: collateral + fee };
}

/** Quotes selling exactly `amount` tokens. */
export function quoteSell(pool: Pool, outcome: number, amount: bigint): Quote {
  if (amount <= 0n) throw new RangeError("Amount must be positive");
  const collateral = sellProceeds(
    pool.quantities,
    pool.liquidity,
    outcome,
    amount,
  );
  const fee = tradeFee(collateral, pool.feeBps);
  return { amount, collateral, fee, total: collateral - fee };
}

/**
 * Quotes the most tokens `budget` can buy, fee included, or returns null if it
 * can't buy any. The program takes a token amount, but people think in what they
 * spend.
 */
export function quoteBudget(
  pool: Pool,
  outcome: number,
  budget: bigint,
): Quote | null {
  const sold = pool.quantities[outcome];
  if (sold === undefined) throw new RangeError("No such outcome");
  // The cost function is at least the largest quantity, so buying `a` costs at
  // least `sold + a - C(q)`. That bounds `a`.
  let low = 0n;
  let high = budget + cost(pool.quantities, pool.liquidity) / ONE + 1n - sold;
  if (sold + high > U64_MAX) high = U64_MAX - sold;
  while (low < high) {
    const middle = (low + high + 1n) / 2n;
    if (quoteBuy(pool, outcome, middle).total <= budget) low = middle;
    else high = middle - 1n;
  }
  return low > 0n ? quoteBuy(pool, outcome, low) : null;
}
