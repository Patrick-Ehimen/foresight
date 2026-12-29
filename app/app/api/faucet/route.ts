import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  unpackAccount,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";

import { RPC_URL } from "@/lib/deployment";
import { claimProblem, FAUCET_AMOUNT } from "@/lib/faucet";
import { configAddress } from "@/lib/pda";
import { createProgram } from "@/lib/program";

const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const DECIMALS = 6;

const refuse = (error: string, status: number) =>
  Response.json({ error }, { status });

/**
 * Returns a transfer of test USDC signed by the faucet, for the claimer to sign
 * and send. The claimer pays its fees, so claiming in bulk isn't free and the
 * faucet needs no SOL. The request only chooses who receives the tokens: the
 * faucet never signs anything a caller wrote.
 */
export async function POST(request: Request) {
  const secret = process.env.FAUCET_KEYPAIR;
  if (!secret) return refuse("The faucet isn’t set up on this server.", 503);

  const wallet = await readWallet(request);
  if (!wallet) return refuse("That isn’t a valid wallet address.", 400);

  try {
    const faucet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
    const connection = new Connection(RPC_URL, "confirmed");
    const [genesis, config] = await Promise.all([
      connection.getGenesisHash(),
      createProgram(connection).account.config.fetch(configAddress()),
    ]);
    // There the collateral would be real money.
    if (genesis === MAINNET_GENESIS) {
      return refuse("There is no faucet on mainnet.", 403);
    }

    const mint = config.collateralMint;
    const source = getAssociatedTokenAddressSync(mint, faucet.publicKey);
    const destination = getAssociatedTokenAddressSync(mint, wallet);
    const [[owner, to, from], blockhash] = await Promise.all([
      connection.getMultipleAccountsInfo([wallet, destination, source]),
      connection.getLatestBlockhash(),
    ]);
    const problem = claimProblem({
      lamports: owner?.lamports ?? 0,
      balance: to && unpackAccount(destination, to).amount,
      stock: from ? unpackAccount(source, from).amount : 0n,
    });
    if (problem) return refuse(problem, 409);

    const transaction = new Transaction({
      feePayer: wallet,
      ...blockhash,
    }).add(
      createAssociatedTokenAccountIdempotentInstruction(
        wallet,
        destination,
        wallet,
        mint,
      ),
      createTransferCheckedInstruction(
        source,
        mint,
        destination,
        faucet.publicKey,
        FAUCET_AMOUNT,
        DECIMALS,
      ),
    );
    transaction.partialSign(faucet);
    return Response.json({
      transaction: transaction
        .serialize({ requireAllSignatures: false })
        .toString("base64"),
      lastValidBlockHeight: blockhash.lastValidBlockHeight,
    });
  } catch (error) {
    // Only the message: details could include the key if it can't be parsed.
    console.error("Faucet failed:", error instanceof Error ? error.name : "");
    return refuse("The faucet isn’t working right now. Please try again.", 502);
  }
}

/** The claimer's address. Program-owned addresses can't sign, so aren't valid. */
async function readWallet(request: Request): Promise<PublicKey | null> {
  try {
    const wallet = new PublicKey((await request.json()).wallet);
    return PublicKey.isOnCurve(wallet) ? wallet : null;
  } catch {
    return null;
  }
}
