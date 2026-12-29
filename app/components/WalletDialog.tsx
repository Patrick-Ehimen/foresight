"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";

import { CloseButton, Dialog } from "./Dialog";
import { Icon, type IconName } from "./Icon";

const WalletDialogContext = createContext<() => void>(() => {});

/** Opens the "Connect a wallet" dialog. */
export const useWalletDialog = () => useContext(WalletDialogContext);

/** Offered when they aren't installed. Once installed, they bring their own logo. */
const suggestions = [
  { name: "Phantom", url: "https://phantom.com", logo: "/wallets/phantom.svg" },
  { name: "Solflare", url: "https://solflare.com", logo: "/wallets/solflare.svg" },
  { name: "Backpack", url: "https://backpack.app", logo: "/wallets/backpack.png" },
];

const reasons: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "wallet",
    title: "Your wallet holds your money",
    text: "Your shares stay in your wallet, and payouts go straight to it.",
  },
  {
    icon: "shieldCheck",
    title: "You approve every trade",
    text: "Nothing moves until you sign it in your wallet.",
  },
  {
    icon: "help",
    title: "You need USDC to trade",
    text: "On devnet it’s a test token with no value. You also need a little devnet SOL for network fees.",
  },
];

const row =
  "grid h-16 w-full grid-cols-[40px_1fr_auto] items-center gap-3.5 rounded-2xl border border-line pr-4 pl-3 text-left text-[15.5px] leading-tight font-semibold hover:border-yes hover:bg-yes-soft";

export function WalletDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { wallets, select } = useWallet();
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const installed = new Set<string>(wallets.map(({ adapter }) => adapter.name));

  return (
    <WalletDialogContext value={show}>
      {children}
      <Dialog
        open={open}
        onClose={close}
        labelledBy="wallet-title"
        className="m-auto w-[760px] max-w-[calc(100vw-28px)] overflow-hidden rounded-3xl shadow-[0_24px_64px_rgb(22_24_33/0.22)]"
      >
        <div className="grid md:grid-cols-[1fr_300px]">
          <div className="grid content-start gap-[18px] p-7">
            <div className="flex items-center justify-between">
              <h2
                id="wallet-title"
                className="text-[21px] font-[650] tracking-[-0.02em]"
              >
                Connect a wallet
              </h2>
              <CloseButton onClick={close} />
            </div>
            <ul className="grid gap-2">
              {wallets.map(({ adapter }) => (
                <li key={adapter.name}>
                  <button
                    className={row}
                    onClick={() => {
                      // With autoConnect on, selecting a wallet connects it.
                      select(adapter.name);
                      close();
                    }}
                  >
                    {/* A data URL, which next/image can't improve. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={adapter.icon}
                      alt=""
                      className="size-10 rounded-xl"
                    />
                    {adapter.name}
                    <span className="rounded-full bg-ok-soft px-2.5 py-1 text-xs text-ok">
                      Detected
                    </span>
                  </button>
                </li>
              ))}
              {suggestions
                .filter(({ name }) => !installed.has(name))
                .map(({ name, url, logo }) => (
                  <li key={name}>
                    <a className={row} href={url} target="_blank" rel="noreferrer">
                      {/* Tiny files, which next/image can't improve. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logo} alt="" className="size-10 rounded-xl" />
                      <span>
                        {name}
                        <small className="mt-0.5 block text-[12.5px] font-medium text-slate">
                          Not installed
                        </small>
                      </span>
                      <span className="text-[13px] font-normal text-slate">
                        Install
                      </span>
                    </a>
                  </li>
                ))}
            </ul>
          </div>

          <aside className="grid content-start gap-5 border-l border-line bg-fog p-7 max-md:hidden">
            <h3 className="text-base font-[650]">New to Solana wallets?</h3>
            {reasons.map(({ icon, title, text }) => (
              <div
                key={title}
                className="grid grid-cols-[36px_1fr] gap-3 text-[13.5px] text-body"
              >
                <span className="grid size-9 place-items-center rounded-[10px] border border-line bg-paper text-yes">
                  <Icon name={icon} size={18} />
                </span>
                <span>
                  <b className="mb-0.5 block text-sm font-bold text-ink">
                    {title}
                  </b>
                  {text}
                </span>
              </div>
            ))}
            <p className="flex items-center gap-2 text-[12.5px] text-slate">
              <span className="size-1.5 rounded-full bg-amber" />
              Network: Solana devnet
            </p>
          </aside>
        </div>
      </Dialog>
    </WalletDialogContext>
  );
}
