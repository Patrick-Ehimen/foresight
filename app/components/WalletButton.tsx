"use client";

import { useWallet } from "@solana/wallet-adapter-react";

import { useCollateralBalance } from "@/hooks/useBalances";
import { formatTokens, shortAddress } from "@/lib/format";

import { useFaucet } from "./FaucetDialog";
import { Skeleton } from "./Skeleton";
import { useWalletDialog } from "./WalletDialog";

const item = "w-full rounded-lg px-3 py-2 text-left hover:bg-fog";

export function WalletButton() {
  const { publicKey, connecting, disconnect } = useWallet();
  const balance = useCollateralBalance();
  const openDialog = useWalletDialog();
  const openFaucet = useFaucet();

  if (!publicKey) {
    return (
      <button
        className="btn btn-primary !h-10 max-md:!h-[34px] max-md:!px-3.5 max-md:!text-[13px]"
        disabled={connecting}
        onClick={openDialog}
      >
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }

  const address = publicKey.toBase58();
  return (
    <div className="flex items-center gap-3">
      <span className="flex items-center gap-1 text-sm text-slate max-lg:hidden">
        {balance === undefined ? (
          <Skeleton className="h-4 w-16" />
        ) : (
          <b className="font-semibold text-ink">{formatTokens(balance)}</b>
        )}
        USDC
      </span>
      {openFaucet && (
        <button
          className="btn btn-yes !h-10 !px-4 !text-sm max-lg:hidden"
          onClick={openFaucet}
        >
          Get test USDC
        </button>
      )}
      <details className="relative text-sm">
        <summary
          aria-label={`Wallet ${address}`}
          className="flex cursor-pointer list-none items-center gap-2.5 rounded-full font-semibold md:h-10 md:border md:border-line md:pr-4 md:pl-1.5 [&::-webkit-details-marker]:hidden"
        >
          <span className="avatar size-[34px] md:size-7" />
          <span className="max-md:hidden">{shortAddress(address)}</span>
        </summary>
        <div className="panel absolute right-0 z-20 mt-2 w-52 !rounded-2xl p-2 shadow-[0_12px_30px_rgb(22_24_33/0.12)]">
          <p className="flex items-center gap-1 px-3 py-2 text-slate lg:hidden">
            {balance === undefined ? (
              <Skeleton className="h-4 w-16" />
            ) : (
              formatTokens(balance)
            )}{" "}
            USDC
          </p>
          {openFaucet && (
            <button className={`${item} lg:hidden`} onClick={openFaucet}>
              Get test USDC
            </button>
          )}
          <button
            className={item}
            onClick={() => void navigator.clipboard.writeText(address)}
          >
            Copy address
          </button>
          <button className={item} onClick={() => void disconnect()}>
            Disconnect
          </button>
        </div>
      </details>
    </div>
  );
}
