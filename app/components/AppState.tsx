"use client";

import { PublicKey } from "@solana/web3.js";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useProgram } from "@/hooks/useProgram";
import { type LoadedHistory, loadHistory } from "@/lib/history";
import { loadMarket, type Market } from "@/lib/markets";
import { configAddress, disputeAddress, proposalAddress } from "@/lib/pda";
import { explains } from "@/lib/position";
import { type Resolution, showsStatus } from "@/lib/resolution";

const RETRY_MS = 2_000;

/** The protocol's settings. New markets copy the fee, bond and window. */
export type Config = {
  /** Also the arbiter. */
  admin: PublicKey;
  treasury: PublicKey;
  collateralMint: PublicKey;
  feeBps: number;
  bond: bigint;
  disputeWindow: number;
};

type AppState = {
  status: "loading" | "ready" | "error";
  /** Every market with verified text, soonest to close first. */
  markets: Market[];
  /** By market address. */
  histories: Readonly<Record<string, LoadedHistory>>;
  /** Proposals and disputes by market address, for markets that have one. */
  resolutions: Readonly<Record<string, Resolution | undefined>>;
  /** Undefined until loaded. */
  config: Config | undefined;
  /** Reads a market again, for example right after changing it. */
  refresh: (address: string) => Promise<void>;
  search: string;
  setSearch: (text: string) => void;
  /** Goes up after each of the user's transactions; reload balances then. */
  tradeCount: number;
  onTraded: () => void;
};

const AppStateContext = createContext<AppState | null>(null);

/** Data shared by every page, so moving between pages doesn't reload it. */
export function useAppState(): AppState {
  const state = useContext(AppStateContext);
  if (!state) throw new Error("useAppState needs an AppStateProvider");
  return state;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { status, markets, refresh } = useLiveMarkets();
  const histories = useHistories(markets);
  const resolutions = useResolutions(markets);
  const config = useConfig();
  const [search, setSearch] = useState("");
  const [tradeCount, setTradeCount] = useState(0);
  const onTraded = useCallback(() => setTradeCount((count) => count + 1), []);

  const value = useMemo(
    () => ({
      status,
      markets,
      histories,
      resolutions,
      config,
      refresh,
      search,
      setSearch,
      tradeCount,
      onTraded,
    }),
    [
      status,
      markets,
      histories,
      resolutions,
      config,
      refresh,
      search,
      tradeCount,
      onTraded,
    ],
  );
  return <AppStateContext value={value}>{children}</AppStateContext>;
}

function useConfig() {
  const program = useProgram();
  const [config, setConfig] = useState<Config>();
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout>;
    const load = () =>
      program.account.config
        .fetch(configAddress())
        .then((account) =>
          setConfig({
            admin: account.admin,
            treasury: account.treasury,
            collateralMint: account.collateralMint,
            feeBps: account.feeBps,
            bond: BigInt(account.defaultBond.toString()),
            disputeWindow: account.defaultDisputeWindow.toNumber(),
          }),
        )
        .catch((error) => {
          console.error("Could not load the config", error);
          retry = setTimeout(load, RETRY_MS);
        });
    void load();
    return () => clearTimeout(retry);
  }, [program]);
  return config;
}

const MAX_ATTEMPTS = 4;

function useLiveMarkets() {
  const program = useProgram();
  const { connection } = program.provider;
  const [state, setState] = useState<Pick<AppState, "status" | "markets">>({
    status: "loading",
    markets: [],
  });
  /**
   * Markets read since the page loaded. They always beat the first fetch, so
   * nothing that changes while it runs is missed.
   */
  const updated = useRef(new Map<string, Market>());

  const update = useCallback((market: Market) => {
    updated.current.set(market.address, market);
    setState((state) => ({
      ...state,
      markets: merge(state.markets, updated.current),
    }));
  }, []);

  const refresh = useCallback(
    async (address: string) => {
      const key = new PublicKey(address);
      // A new market's text can take a moment to become readable.
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
          const account = await program.account.market.fetch(key, "confirmed");
          const market = await loadMarket(connection, key, account);
          if (market) return update(market);
        } catch (error) {
          console.error("Could not load a market", error);
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    },
    [program, connection, update],
  );

  useEffect(() => {
    let active = true;
    // Subscribing before fetching means no change is missed in between.
    const subscription = connection.onProgramAccountChange(
      program.programId,
      async ({ accountId, accountInfo }) => {
        try {
          const account = program.coder.accounts.decode(
            "market",
            accountInfo.data,
          );
          const market = await loadMarket(connection, accountId, account);
          if (!active) return;
          if (market) update(market);
          else void refresh(accountId.toBase58());
        } catch (error) {
          console.error("Ignored a market update", error);
        }
      },
      {
        commitment: "confirmed",
        filters: [{ memcmp: program.coder.accounts.memcmp("market") }],
      },
    );

    async function load() {
      try {
        const accounts = await program.account.market.all();
        const results = await Promise.allSettled(
          accounts.map(({ publicKey, account }) =>
            loadMarket(connection, publicKey, account),
          ),
        );
        if (!active) return;
        const failed = results.flatMap((result, index) =>
          result.status === "rejected" ? accounts[index].publicKey : [],
        );
        if (failed.length > 0 && failed.length === accounts.length) {
          throw new Error("No market's text could be loaded");
        }
        const known = results.flatMap((result) =>
          result.status === "fulfilled" && result.value ? result.value : [],
        );
        setState({ status: "ready", markets: merge(known, updated.current) });
        for (const address of failed) void refresh(address.toBase58());
      } catch (error) {
        console.error("Could not load markets", error);
        if (active) setState((state) => ({ ...state, status: "error" }));
      }
    }
    void load();

    return () => {
      active = false;
      void connection.removeProgramAccountChangeListener(subscription);
    };
  }, [program, connection, update, refresh]);

  return { ...state, refresh };
}

/** Reads the proposal and dispute of each market that has them. */
function useResolutions(markets: Market[]) {
  const program = useProgram();
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>(
    {},
  );
  /** The status each market's accounts were read for. */
  const loaded = useRef(new Map<string, string>());

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout>;
    async function load() {
      const stale = markets.filter(
        ({ address, status }) =>
          status !== "open" &&
          status !== "closed" &&
          loaded.current.get(address) !== status,
      );
      if (stale.length === 0) return;
      const keys = stale.map(({ address }) => new PublicKey(address));
      let missing = false;
      try {
        const [proposals, disputes] = await Promise.all([
          program.account.proposal.fetchMultiple(
            keys.map(proposalAddress),
            "confirmed",
          ),
          program.account.dispute.fetchMultiple(
            keys.map(disputeAddress),
            "confirmed",
          ),
        ]);
        if (!active) return;
        const found: Record<string, Resolution> = {};
        stale.forEach(({ address, status }, index) => {
          const proposal = proposals[index];
          const dispute = disputes[index];
          // The market's change can arrive before these can be read.
          if (!proposal || (status === "disputed" && !dispute)) {
            missing = true;
            return;
          }
          loaded.current.set(address, status);
          found[address] = {
            proposal: {
              proposer: proposal.proposer.toBase58(),
              outcome: proposal.outcome,
              proposedAt: proposal.proposedAt.toNumber(),
              deadline: proposal.disputeDeadline.toNumber(),
            },
            dispute: dispute && {
              disputer: dispute.disputer.toBase58(),
              createdAt: dispute.createdAt.toNumber(),
              rulingDeadline: dispute.rulingDeadline.toNumber(),
            },
          };
        });
        setResolutions((all) => ({ ...all, ...found }));
      } catch (error) {
        console.error("Could not load proposals", error);
        missing = true;
      }
      if (missing && active) retry = setTimeout(load, RETRY_MS);
    }
    void load();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [program, markets]);

  return resolutions;
}

function merge(markets: Market[], updated: Map<string, Market>): Market[] {
  const all = new Map(markets.map((market) => [market.address, market]));
  for (const [address, market] of updated) all.set(address, market);
  return [...all.values()].sort(
    (a, b) =>
      a.closeTime - b.closeTime || Number(a.marketId - b.marketId),
  );
}

/** Loads what happened to each market, again whenever the market changes. */
function useHistories(markets: Market[]) {
  const program = useProgram();
  const [histories, setHistories] = useState<Record<string, LoadedHistory>>({});
  /** The state each market's history was loaded for. */
  const loaded = useRef(new Map<string, string>());

  useEffect(() => {
    let active = true;
    // One market at a time: public RPCs limit how much can be asked at once.
    async function load() {
      for (const market of markets) {
        const key = [market.status, ...market.quantities].join();
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          if (!active) return;
          if (loaded.current.get(market.address) === key) break;
          try {
            const history = await loadHistory(program, market.address);
            if (!active) return;
            setHistories((all) => ({ ...all, [market.address]: history }));
            // An account update can arrive before its transaction can be read.
            if (
              history.truncated ||
              (explains(history.trades, history.events, market.quantities) &&
                showsStatus(history.events, market.status)) ||
              attempt === MAX_ATTEMPTS
            ) {
              loaded.current.set(market.address, key);
              break;
            }
          } catch (error) {
            console.error("Could not load history", error);
            // Keeps what was loaded before, if anything.
            if (active && attempt === MAX_ATTEMPTS) {
              setHistories((all) => ({
                ...all,
                [market.address]: all[market.address] ?? null,
              }));
            }
          }
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [program, markets]);

  return histories;
}
