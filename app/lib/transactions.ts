/**
 * Files transactions under their own signature.
 *
 * `getTransactions` sends one JSON-RPC batch and returns the replies as they
 * came. A server may answer a batch in any order, and devnet does, so the
 * position in the result says nothing about which transaction it is.
 */
export function bySignature<
  T extends { transaction: { signatures: string[] } },
>(transactions: readonly (T | null)[]): Map<string, T> {
  return new Map(
    transactions
      .filter((transaction) => transaction !== null)
      .map((transaction) => [transaction.transaction.signatures[0], transaction]),
  );
}
