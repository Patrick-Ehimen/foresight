import { PublicKey, Transaction } from "@solana/web3.js";

/** The Wallet Standard's name for the network an RPC serves. */
export const chainOf = (rpcUrl: string) =>
  rpcUrl.includes("devnet") ? "solana:devnet" : "solana:localnet";

type Account = { address: string; chains: readonly string[] };
type SignFeature = {
  signTransaction(input: {
    account: Account;
    chain: string;
    transaction: Uint8Array;
  }): Promise<readonly { signedTransaction: Uint8Array }[]>;
};
type StandardWallet = {
  accounts: readonly Account[];
  features: Readonly<Record<string, unknown>>;
};

/**
 * Signs like the wallet adapter does, but also names the network, which the
 * adapter leaves out. A wallet set to another network can then preview the
 * transaction on the right one. Null if this wallet can't be asked that way.
 */
export async function signOnChain(
  adapter: object,
  owner: PublicKey,
  chain: string,
  transaction: Transaction,
): Promise<Transaction | null> {
  const wallet = (adapter as { wallet?: StandardWallet }).wallet;
  const feature = wallet?.features?.["solana:signTransaction"] as
    | SignFeature
    | undefined;
  const account = wallet?.accounts?.find(
    ({ address }) => address === owner.toBase58(),
  );
  if (!feature || !account?.chains.includes(chain)) return null;
  const [{ signedTransaction }] = await feature.signTransaction({
    account,
    chain,
    transaction: new Uint8Array(
      transaction.serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      }),
    ),
  });
  return Transaction.from(signedTransaction);
}
