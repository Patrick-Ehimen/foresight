"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useMemo, useState } from "react";

import { useAct } from "@/hooks/useAct";
import { useCollateralBalance } from "@/hooks/useBalances";
import { useNow } from "@/hooks/useNow";
import { createInstructions, marketRent } from "@/lib/actions";
import {
  CATEGORIES,
  closeTimeOf,
  DEPTHS,
  type Draft,
  draftProblems,
  type Field,
  MAX_OUTCOME,
  MAX_OUTCOMES,
  MAX_QUESTION,
  metadataOf,
  MIN_OUTCOMES,
} from "@/lib/draft";
import {
  formatCents,
  formatDateTime,
  formatSol,
  formatTokens,
  formatWindow,
} from "@/lib/format";
import type { History } from "@/lib/history";
import { requiredDeposit } from "@/lib/lmsr";
import type { Market } from "@/lib/markets";
import { encodeMetadata, rememberMetadata, toHex } from "@/lib/metadata";
import { createOrder } from "@/lib/order";
import { marketAddress } from "@/lib/pda";

import { useAppState } from "./AppState";
import { ConfirmDialog } from "./ConfirmDialog";
import { useFaucet } from "./FaucetDialog";
import { TabBar } from "./Header";
import { Icon } from "./Icon";
import { MarketCard } from "./MarketCard";
import { Row } from "./TradeForm";
import { useWalletDialog } from "./WalletDialog";

const USDC = 1_000_000n;
const YES_NO = ["Yes", "No"];
const empty: Draft = {
  question: "",
  outcomes: YES_NO,
  category: CATEGORIES[0],
  date: "",
  time: "16:00",
  rules: "",
  source: "",
};
const noHistory: History = {
  trades: [],
  events: [],
  createdAt: null,
  truncated: false,
};

/** Only has to be different for each market of the same creator. */
const newMarketId = () => BigInt(Date.now());

export function CreatePage() {
  const { publicKey } = useWallet();
  const { config, refresh } = useAppState();
  const openWallets = useWalletDialog();
  const openFaucet = useFaucet();
  const balance = useCollateralBalance();
  const router = useRouter();
  const now = useNow();
  const { stage, act } = useAct();
  const id = useId();

  const [draft, setDraft] = useState(empty);
  /** Kept apart, so switching to Yes or No and back doesn't lose them. */
  const [names, setNames] = useState(["", "", ""]);
  const [depthIndex, setDepthIndex] = useState(DEPTHS.indexOf(500));
  const [checked, setChecked] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [opening, setOpening] = useState(false);

  const change = (edit: Partial<Draft>) =>
    setDraft((draft) => ({ ...draft, ...edit }));
  const setOutcomes = (outcomes: string[]) => {
    setNames(outcomes);
    change({ outcomes });
  };

  const problems = draftProblems(draft, now);
  const shown = checked ? problems : {};
  const binary = draft.outcomes === YES_NO;
  const count = draft.outcomes.length;
  const depth = DEPTHS[depthIndex];
  const liquidity = BigInt(depth) * USDC;
  const deposit = requiredDeposit(liquidity, count);
  const closeTime = closeTimeOf(draft);
  const short = balance !== undefined && balance < deposit;
  const move = useMemo(
    () =>
      createOrder(
        {
          quantities: Array.from({ length: count }, () => 0n),
          liquidity: BigInt(depth) * USDC,
          feeBps: 0,
        },
        "buy",
        0,
        100n * USDC,
        0,
      )?.priceImpact ?? 0,
    [count, depth],
  );

  const metadata = metadataOf(draft);
  const preview: Market = {
    address: "preview",
    creator: PublicKey.default,
    marketId: 0n,
    status: "open",
    bond: 0n,
    disputeWindow: 0,
    answer: null,
    quantities: draft.outcomes.map(() => 0n),
    liquidity,
    feeBps: 0,
    closeTime: Number.isNaN(closeTime) ? now : closeTime,
    metadata: {
      ...metadata,
      question: metadata.question || "Your question appears here",
      outcomes: metadata.outcomes.map(
        (name, index) => name || `Outcome ${index + 1}`,
      ),
    },
  };

  function review() {
    setChecked(true);
    const first = (Object.keys(problems) as Field[])[0];
    if (first) document.getElementById(`${id}-${first}`)?.focus();
    else setReviewing(true);
  }

  async function create() {
    if (!publicKey) return;
    const text = encodeMetadata(metadata);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", text));
    const marketId = newMarketId();
    const address = marketAddress(publicKey, marketId).toBase58();
    const signature = await act({
      build: (context) =>
        createInstructions(context, {
          marketId,
          text,
          hash,
          outcomeCount: count,
          liquidity,
          closeTime,
        }),
      pending: "Creating your market",
      success: { title: "Market created", detail: "Trading is open" },
      messages: {
        sol: {
          title: "Not enough SOL",
          detail: `You need about ${formatSol(marketRent(count))} for the market’s accounts.`,
        },
      },
    });
    setReviewing(false);
    if (!signature) return;
    setOpening(true);
    await rememberMetadata(text, toHex(hash));
    await refresh(address);
    router.push(`/market/${address}`);
  }

  const costs = (
    <>
      <Row label="Liquidity deposit">{formatTokens(deposit)} USDC</Row>
      <Row label="Account rent">{formatSol(marketRent(count))}</Row>
      <Row label="Network fee">0.000005 SOL</Row>
    </>
  );

  return (
    <>
      <main className="mx-auto grid max-w-[1280px] grid-cols-1 items-start gap-6 px-[18px] pb-28 md:px-10 md:pt-10 md:pb-14 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          <h1 className="text-2xl font-[650] tracking-[-0.02em] md:text-[38px] md:leading-[1.1] md:tracking-[-0.03em]">
            Create a market
          </h1>
          <p className="mt-2.5 mb-6 max-w-[56ch] text-[15.5px] text-slate md:mb-8">
            Ask a clear question with an answer anyone can check. Traders set the
            odds; you provide the starting liquidity.
          </p>

          <section className="panel grid gap-7 p-5 md:p-8">
            <div>
              <label htmlFor={`${id}-question`} className="label">
                Question
              </label>
              <div
                className="input !px-[18px] !py-4"
                data-invalid={shown.question && ""}
              >
                <input
                  id={`${id}-question`}
                  value={draft.question}
                  maxLength={MAX_QUESTION}
                  placeholder="Will JUP close above $2.00 on June 30, 2027?"
                  onChange={(event) => change({ question: event.target.value })}
                  className="text-lg font-medium"
                />
                <span className="flex-none self-end text-[12.5px] text-faint">
                  {draft.question.length} / {MAX_QUESTION}
                </span>
              </div>
              <Hint problem={shown.question}>
                Include the date and the exact threshold, so there is only one
                possible answer.
              </Hint>
            </div>

            <div>
              <span className="label">Outcomes</span>
              <Segments>
                <Segment on={binary} onClick={() => change({ outcomes: YES_NO })}>
                  Yes or No
                </Segment>
                <Segment on={!binary} onClick={() => change({ outcomes: names })}>
                  Multiple outcomes
                </Segment>
              </Segments>
              {!binary && (
                <div className="mt-3 grid gap-2">
                  {draft.outcomes.map((name, index) => (
                    <div
                      key={index}
                      className="input !min-h-[46px] !pr-2"
                      data-invalid={shown.outcomes && ""}
                    >
                      <input
                        id={index === 0 ? `${id}-outcomes` : undefined}
                        aria-label={`Outcome ${index + 1}`}
                        value={name}
                        maxLength={MAX_OUTCOME}
                        placeholder={`Outcome ${index + 1}`}
                        onChange={(event) =>
                          setOutcomes(
                            draft.outcomes.with(index, event.target.value),
                          )
                        }
                      />
                      {count > MIN_OUTCOMES && (
                        <button
                          aria-label={`Remove outcome ${index + 1}`}
                          className="grid size-8 flex-none place-items-center rounded-full text-slate hover:bg-fog"
                          onClick={() =>
                            setOutcomes(draft.outcomes.toSpliced(index, 1))
                          }
                        >
                          <Icon name="close" size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  {count < MAX_OUTCOMES && (
                    <button
                      className="btn btn-ghost !h-[42px] justify-self-start !text-sm"
                      onClick={() => setOutcomes([...draft.outcomes, ""])}
                    >
                      Add outcome
                    </button>
                  )}
                  <Hint problem={shown.outcomes}>
                    Exactly one has to win. Add “Other” if something else could.
                  </Hint>
                </div>
              )}
            </div>

            <div>
              <span className="label">Category</span>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((category) => (
                  <button
                    key={category}
                    className="tab !h-9"
                    aria-pressed={draft.category === category}
                    onClick={() => change({ category })}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="label">Trading closes</span>
              <div className="grid grid-cols-2 gap-3 md:gap-4">
                <div className="input relative" data-invalid={shown.close && ""}>
                  <Icon name="calendar" size={18} className="text-slate" />
                  <input
                    id={`${id}-close`}
                    type="date"
                    aria-label="Date"
                    value={draft.date}
                    onChange={(event) => change({ date: event.target.value })}
                  />
                </div>
                <div className="input relative" data-invalid={shown.close && ""}>
                  <Icon name="clock" size={18} className="text-slate" />
                  <input
                    type="time"
                    aria-label="Time, in UTC"
                    value={draft.time}
                    onChange={(event) => change({ time: event.target.value })}
                  />
                  <span className="text-slate">UTC</span>
                </div>
              </div>
              {shown.close && <Hint problem={shown.close} />}
            </div>

            <div>
              <span className="label">How it resolves</span>
              <Segments>
                <Segment on={false} disabled>
                  <Icon name="trend" weight={2.2} className="max-md:hidden" />
                  Pyth price feed
                  <span className="chip !h-5 !bg-paper !px-2 !text-[11px]">
                    Soon
                  </span>
                </Segment>
                <Segment on>
                  <Icon name="people" weight={2.2} className="max-md:hidden" />
                  Proposal and dispute
                </Segment>
              </Segments>
              <div className="mt-3 grid gap-4 rounded-2xl bg-fog p-[18px]">
                <div>
                  <label
                    htmlFor={`${id}-rules`}
                    className="label !text-[12.5px] !font-medium text-slate"
                  >
                    Rules
                  </label>
                  <div className="input !py-3" data-invalid={shown.rules && ""}>
                    <textarea
                      id={`${id}-rules`}
                      rows={3}
                      value={draft.rules}
                      placeholder="Resolves Yes if the JUP-USD price is above $2.00 at 16:00 UTC on June 30, 2027. Otherwise it resolves No."
                      onChange={(event) => change({ rules: event.target.value })}
                      className="resize-y text-[14.5px]"
                    />
                  </div>
                  {shown.rules && <Hint problem={shown.rules} />}
                </div>
                <div>
                  <label
                    htmlFor={`${id}-source`}
                    className="label !text-[12.5px] !font-medium text-slate"
                  >
                    Where to check the answer
                  </label>
                  <div
                    className="input !min-h-[46px]"
                    data-invalid={shown.source && ""}
                  >
                    <input
                      id={`${id}-source`}
                      value={draft.source}
                      maxLength={60}
                      placeholder="Coinbase JUP-USD"
                      onChange={(event) =>
                        change({ source: event.target.value })
                      }
                      className="text-[14.5px]"
                    />
                  </div>
                  {shown.source && <Hint problem={shown.source} />}
                </div>
                {config && (
                  <p className="text-[13px] text-slate">
                    Anyone can propose the answer with a{" "}
                    {formatTokens(config.bond)} USDC bond, and anyone can dispute
                    it for {formatWindow(config.disputeWindow)}.
                  </p>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor={`${id}-depth`} className="label !mb-0">
                  Liquidity depth
                </label>
                <span className="font-[650]">
                  {depth.toLocaleString("en-US")}
                </span>
              </div>
              <input
                id={`${id}-depth`}
                type="range"
                min={0}
                max={DEPTHS.length - 1}
                value={depthIndex}
                aria-valuetext={depth.toLocaleString("en-US")}
                onChange={(event) => setDepthIndex(Number(event.target.value))}
                className="slider mt-3 mb-1 w-full"
                style={{
                  background: `linear-gradient(to right, var(--color-ink) ${(depthIndex / (DEPTHS.length - 1)) * 100}%, var(--color-line) 0)`,
                }}
              />
              <div className="flex justify-between gap-4 text-xs text-faint">
                <span>Thin, prices move fast</span>
                <span className="text-right">Deep, prices move slowly</span>
              </div>
              <p className="mt-3.5 rounded-[14px] border border-line px-4 py-3.5 text-[13.5px] leading-[1.55] text-body">
                With a depth of {depth.toLocaleString("en-US")}, a $100 trade
                moves the price by about {formatCents(move)}. You deposit{" "}
                <b className="font-bold">{formatTokens(deposit)} USDC</b>, which
                is the most the market maker can lose (depth × ln {count}).
                Whatever isn’t paid out comes back to you after the market
                resolves.
              </p>
            </div>
          </section>
        </div>

        <aside className="grid gap-5 lg:sticky lg:top-6">
          <span className="text-[13.5px] font-semibold text-slate">Preview</span>
          <div inert>
            <MarketCard market={preview} history={noHistory} />
          </div>
          <section className="panel p-[22px]">
            <dl className="grid gap-[11px] text-sm">
              {costs}
              <div className="mt-1 flex items-baseline justify-between border-t border-line pt-4">
                <dt className="text-slate">You pay now</dt>
                <dd className="num text-[26px]">{formatTokens(deposit)} USDC</dd>
              </div>
            </dl>
            <button
              className={`btn mt-5 !h-14 w-full !text-[16.5px] ${short ? "btn-off" : "btn-primary"}`}
              disabled={opening || short || (!!publicKey && !config)}
              onClick={publicKey ? review : openWallets}
            >
              {opening ? (
                <>
                  <span className="spin" /> Opening your market
                </>
              ) : !publicKey ? (
                "Connect wallet"
              ) : short ? (
                "Not enough USDC"
              ) : (
                "Create market"
              )}
            </button>
            {short && (
              <p className="mt-3 text-center text-[13px] text-slate">
                You have {formatTokens(balance)} USDC. Choose a lower depth
                {openFaucet && (
                  <>
                    {" "}
                    or{" "}
                    <button
                      className="font-semibold text-yes"
                      onClick={openFaucet}
                    >
                      get test USDC
                    </button>
                  </>
                )}
                .
              </p>
            )}
            {checked && Object.keys(problems).length > 0 && (
              <p role="alert" className="mt-3 text-center text-[13px] text-no-ink">
                Fix the fields marked in red first.
              </p>
            )}
            <p className="mt-3 text-center text-[13px] text-slate">
              Trading opens as soon as the transaction confirms.
            </p>
          </section>
        </aside>
      </main>
      <TabBar />
      <ConfirmDialog
        open={reviewing}
        title="Create this market"
        subtitle={metadata.question}
        note="The question, outcomes and closing time are stored on Solana and can’t be changed afterwards."
        confirm="Confirm in wallet"
        busy="Creating your market"
        stage={stage}
        onClose={() => setReviewing(false)}
        onConfirm={create}
      >
        <Row label="Outcomes">
          {binary ? "Yes or No" : `${count} outcomes`}
        </Row>
        <Row label="Trading closes">
          {Number.isNaN(closeTime) ? "–" : formatDateTime(closeTime)}
        </Row>
        {costs}
      </ConfirmDialog>
    </>
  );
}

function Hint({
  problem,
  children,
}: {
  problem?: string;
  children?: ReactNode;
}) {
  return (
    <p
      className={`mt-2 text-[13px] ${problem ? "text-no-ink" : "text-slate"}`}
    >
      {problem ?? children}
    </p>
  );
}

const Segments = ({ children }: { children: ReactNode }) => (
  <div className="flex gap-1 rounded-[14px] bg-fog p-1">{children}</div>
);

function Segment({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] px-2 text-[14.5px] font-semibold text-slate aria-pressed:bg-paper aria-pressed:text-ink aria-pressed:shadow-[0_1px_2px_rgb(22_24_33/0.08)] disabled:font-medium disabled:text-faint"
    >
      {children}
    </button>
  );
}
