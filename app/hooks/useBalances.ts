"use client";

import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useEffect, useState } from "react";

import { useAppState } from "@/components/AppState";
import type { Market } from "@/lib/markets";
import { vaultAddress } from "@/lib/pda";
import { outcomeAccount } from "@/lib/trade";

/** A token account's balance in base units; null if it doesn't exist. */
type Balance = bigint | null;

const RETRY_MS = 3_000;

/** The most accounts one request can ask for. */
const BATCH = 100;

/** Reads token accounts again after every transaction. Undefined until known. */
function useTokenAccounts(addresses: string): Balance[] | undefined {
  const { connection } = useConnection();
  const { tradeCount } = useAppState();
  const [result, setResult] = useState<{
    addresses: string;
    balances: Balance[];
  }>();

  useEffect(() => {
    if (!addresses) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout>;
    const keys = addresses.split(",").map((address) => new PublicKey(address));
    const batches = Array.from(
      { length: Math.ceil(keys.length / BATCH) },
      (_, index) => keys.slice(index * BATCH, (index + 1) * BATCH),
    );
    const load = () =>
      Promise.all(
        batches.map((batch) =>
          connection.getMultipleAccountsInfo(batch, "confirmed"),
        ),
      )
        .then((accounts) => {
          const balances = accounts.flat().map((account) =>
            account ? readAmount(account.data) : null,
          );
          if (active) setResult({ addresses, balances });
        })
        .catch((error) => {
          console.error("Could not load balances", error);
          if (active) retry = setTimeout(load, RETRY_MS);
        });
    void load();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [connection, addresses, tradeCount]);

  // Never show one wallet's or market's balances for another.
  return addresses && result?.addresses === addresses
    ? result.balances
    : undefined;
}

/** Both token programs store the amount at byte 64. */
const readAmount = (data: Uint8Array) =>
  new DataView(data.buffer, data.byteOffset).getBigUint64(64, true);

/** The connected wallet's collateral; undefined until known. */
export function useCollateralBalance(): bigint | undefined {
  const { publicKey } = useWallet();
  const { config } = useAppState();
  const balances = useTokenAccounts(
    publicKey && config
      ? getAssociatedTokenAddressSync(
          config.collateralMint,
          publicKey,
          true,
        ).toBase58()
      : "",
  );
  return balances && (balances[0] ?? 0n);
}

/** The connected wallet's shares of each outcome; undefined until known. */
export function useShares(market: Market): Balance[] | undefined {
  return useAllShares([market])?.[0];
}

/** The same for many markets, in their order. */
export function useAllShares(markets: Market[]): Balance[][] | undefined {
  const { publicKey } = useWallet();
  const balances = useTokenAccounts(
    publicKey
      ? markets
          .flatMap((market) =>
            market.quantities.map((_, outcome) =>
              shareAccount(market.address, outcome, publicKey),
            ),
          )
          .join()
      : "",
  );
  return balances && splitByMarket(balances, markets);
}

function splitByMarket(balances: Balance[], markets: Market[]): Balance[][] {
  let start = 0;
  return markets.map(({ quantities }) => {
    const end = start + quantities.length;
    const shares = balances.slice(start, end);
    start = end;
    return shares;
  });
}

/** Deriving an address is slow, and markets change often. */
const derived = new Map<string, string>();

function shareAccount(market: string, outcome: number, owner: PublicKey) {
  const key = `${market}/${outcome}/${owner.toBase58()}`;
  let address = derived.get(key);
  if (!address) {
    address = outcomeAccount(new PublicKey(market), outcome, owner).toBase58();
    derived.set(key, address);
  }
  return address;
}

/** What a market's vault holds; undefined until known, or without a market. */
export function useVaultBalance(market: Market | null): bigint | undefined {
  const balances = useTokenAccounts(
    market ? vaultAddress(new PublicKey(market.address)).toBase58() : "",
  );
  return balances && (balances[0] ?? 0n);
}
