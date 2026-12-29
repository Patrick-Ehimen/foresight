"use client";

import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import type { ReactNode } from "react";

import { RPC_URL } from "@/lib/deployment";

import { AppStateProvider } from "./AppState";
import { FaucetProvider } from "./FaucetDialog";
import { ToastProvider } from "./Toasts";
import { WalletDialogProvider } from "./WalletDialog";

// Wallets that follow the Wallet Standard (Phantom, Solflare, Backpack...)
// register themselves, so none are listed here.
const wallets: [] = [];

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConnectionProvider
      endpoint={RPC_URL}
      config={{ commitment: "confirmed" }}
    >
      <WalletProvider wallets={wallets} autoConnect>
        <AppStateProvider>
          <ToastProvider>
            <WalletDialogProvider>
              <FaucetProvider>{children}</FaucetProvider>
            </WalletDialogProvider>
          </ToastProvider>
        </AppStateProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
