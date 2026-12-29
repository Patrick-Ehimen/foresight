"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { type ReactNode, useState } from "react";

import { useAct } from "@/hooks/useAct";
import {
  useCollateralBalance,
  useShares,
  useVaultBalance,
} from "@/hooks/useBalances";
import {
  DISPUTE_RENT,
  disputeInstructions,
  PROPOSAL_RENT,
  proposeInstructions,
  rulingInstructions,
  stepInstructions,
  withdrawInstructions,
} from "@/lib/actions";
import {
  formatShares,
  formatSol,
  formatTokens,
  formatUsd,
  formatWindow,
} from "@/lib/format";
import type { Market } from "@/lib/markets";
import {
  type Answer,
  disputeGain,
  owed,
  payout,
  type Phase,
  type Proposal,
  type Resolution,
  type Step,
} from "@/lib/resolution";

import { useAppState } from "./AppState";
import { ConfirmDialog } from "./ConfirmDialog";
import { useFaucet } from "./FaucetDialog";
import { Icon } from "./Icon";
import { answerColor, answerName, isNo } from "./Outcome";
import { type Claim, RedeemDialog } from "./RedeemDialog";
import { HoldingSkeleton, Skeleton } from "./Skeleton";
import { Row } from "./TradeForm";
import { useWalletDialog } from "./WalletDialog";

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel grid gap-4 p-6">
      <h2 className="panel-title">{title}</h2>
      {children}
    </section>
  );
}

const Text = ({ children }: { children: ReactNode }) => (
  <p className="text-sm leading-[1.55] text-body">{children}</p>
);

const cta = "btn !h-[54px] w-full !text-base";

/** The answers to choose from, two to a row. */
function Choices({
  market,
  options,
  chosen,
  onChoose,
}: {
  market: Market;
  options: Answer[];
  chosen: Answer | null;
  onChoose: (answer: Answer) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {options.map((answer) => (
        <button
          key={answer}
          aria-pressed={answer === chosen}
          onClick={() => onChoose(answer)}
          className={`h-[52px] truncate rounded-[14px] border-[1.5px] border-line px-3 font-semibold text-slate ${
            answer === "invalid"
              ? "col-span-2 aria-pressed:border-ink aria-pressed:bg-fog aria-pressed:text-ink"
              : isNo(market, answer)
                ? "aria-pressed:border-no aria-pressed:bg-no-soft aria-pressed:text-no-ink aria-pressed:shadow-[0_0_0_3px_rgb(207_59_104/0.1)]"
                : "aria-pressed:border-yes aria-pressed:bg-yes-soft aria-pressed:text-yes-ink aria-pressed:shadow-[0_0_0_3px_rgb(46_75_245/0.12)]"
          }`}
        >
          {answer === "invalid"
            ? "Invalid, no right answer"
            : answerName(market, answer)}
        </button>
      ))}
    </div>
  );
}

const outcomesOf = (market: Market) => market.quantities.map((_, i) => i);

/** Everything that can stop someone posting a bond, or the button to do it. */
function BondButton({
  market,
  blocked,
  className,
  label,
  onClick,
}: {
  market: Market;
  /** A reason this wallet can't act, if there is one. */
  blocked?: string | false;
  className: string;
  label: string;
  onClick: () => void;
}) {
  const { publicKey } = useWallet();
  const { config } = useAppState();
  const balance = useCollateralBalance();
  const openWallets = useWalletDialog();
  const openFaucet = useFaucet();
  if (!publicKey) {
    return (
      <button className={`${cta} btn-primary`} onClick={openWallets}>
        Connect wallet
      </button>
    );
  }
  if (blocked) return <Text>{blocked}</Text>;
  const short = balance !== undefined && balance < market.bond;
  return (
    <>
      <button
        className={`${cta} ${short || !config ? "btn-off" : className}`}
        disabled={short || !config || balance === undefined}
        onClick={onClick}
      >
        {short ? "Not enough USDC" : label}
      </button>
      {openFaucet && (
        <button
          className="text-center text-[13.5px] font-semibold text-yes"
          onClick={openFaucet}
        >
          Get test USDC
        </button>
      )}
    </>
  );
}

export function ProposeBox({ market }: { market: Market }) {
  const { stage, act } = useAct();
  const [outcome, setOutcome] = useState<number | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const bond = `${formatTokens(market.bond)} USDC`;
  const window = formatWindow(market.disputeWindow);
  const name = outcome === null ? "" : answerName(market, outcome);

  async function propose() {
    await act({
      market: market.address,
      build: (context) => proposeInstructions(context, market, outcome!),
      pending: `Proposing ${name}`,
      success: {
        title: `You proposed ${name}`,
        detail: `It becomes final in ${window} if nobody disputes`,
      },
    });
    setReviewing(false);
  }

  return (
    <Box title="Know the answer?">
      <Text>
        Propose it with a {bond} bond. If nobody disputes within {window}, it
        becomes final and you get your bond back. If someone does, the arbiter
        decides, and you lose the bond if you were wrong.
      </Text>
      <div>
        <span className="label">The answer is</span>
        <Choices
          market={market}
          options={outcomesOf(market)}
          chosen={outcome}
          onChoose={(answer) => setOutcome(answer as number)}
        />
      </div>
      <dl className="grid gap-2.5 border-t border-line pt-4 text-sm">
        <Row label="Your bond">{bond}</Row>
        <Row label="If nobody disputes">You get {bond} back</Row>
        <Row label="If you’re disputed and wrong">
          <span className="text-no-ink">−{bond}</span>
        </Row>
      </dl>
      {outcome === null ? (
        <button className={`${cta} btn-off`} disabled>
          Choose an answer
        </button>
      ) : (
        <BondButton
          market={market}
          className="btn-primary"
          label={`Propose ${name}`}
          onClick={() => setReviewing(true)}
        />
      )}
      <ConfirmDialog
        open={reviewing}
        title={`Propose ${name}`}
        subtitle={market.metadata.question}
        note="The bond stays locked on chain until the result is final. Nobody can take it unless the arbiter rules against your answer."
        confirm="Confirm in wallet"
        busy="Posting your bond"
        stage={stage}
        onClose={() => setReviewing(false)}
        onConfirm={propose}
      >
        <Row label="Your answer">{name}</Row>
        <Row label="Bond you post">{bond}</Row>
        <Row label="Open to disputes for">{window}</Row>
        <Row label="Account deposit, not returned">
          {formatSol(PROPOSAL_RENT)}
        </Row>
        <Row label="Network fee">0.000005 SOL</Row>
      </ConfirmDialog>
    </Box>
  );
}

export function DisputeBox({
  market,
  proposal,
}: {
  market: Market;
  proposal: Proposal;
}) {
  const { publicKey } = useWallet();
  const { stage, act } = useAct();
  const [reviewing, setReviewing] = useState(false);
  const bond = `${formatTokens(market.bond)} USDC`;
  const gain = `+${formatTokens(disputeGain(market.bond, market.feeBps))} USDC`;
  const name = answerName(market, proposal.outcome);
  const terms = (
    <>
      <Row label="Your bond">{bond}</Row>
      <Row label="If you’re right">
        <span className="text-ok">{gain}</span>
      </Row>
      <Row label="If you’re wrong">
        <span className="text-no-ink">−{bond}</span>
      </Row>
    </>
  );

  async function dispute() {
    await act({
      market: market.address,
      build: (context) => disputeInstructions(context, market),
      pending: "Disputing the answer",
      success: {
        title: `You disputed ${name}`,
        detail: "The arbiter now decides the answer",
      },
    });
    setReviewing(false);
  }

  return (
    <Box title="Think the answer is wrong?">
      <Text>
        Post a bond equal to the proposer’s to send this market to the arbiter.
        If the arbiter agrees that {name} is wrong, you get your bond back plus
        the proposer’s bond, minus a {market.feeBps / 100}% fee. If not, you lose
        your bond.
      </Text>
      <dl className="grid gap-2.5 border-t border-line pt-4 text-sm">
        {terms}
      </dl>
      <BondButton
        market={market}
        blocked={
          publicKey?.toBase58() === proposal.proposer &&
          "You proposed this answer, so you can’t dispute it."
        }
        className="border-[1.5px] border-no text-no-ink"
        label={`Dispute with ${bond} bond`}
        onClick={() => setReviewing(true)}
      />
      <ConfirmDialog
        open={reviewing}
        title={`Dispute ${name}`}
        subtitle={market.metadata.question}
        note="If the arbiter calls the question invalid, or doesn’t rule in time, both bonds are returned in full."
        confirm="Confirm in wallet"
        busy="Posting your bond"
        stage={stage}
        onClose={() => setReviewing(false)}
        onConfirm={dispute}
      >
        {terms}
        <Row label="Account deposit, not returned">
          {formatSol(DISPUTE_RENT)}
        </Row>
        <Row label="Network fee">0.000005 SOL</Row>
      </ConfirmDialog>
    </Box>
  );
}

/** Only the arbiter sees this. */
export function RulingBox({
  market,
  resolution,
}: {
  market: Market;
  resolution: Resolution;
}) {
  const { stage, act } = useAct();
  const [ruling, setRuling] = useState<Answer | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const bond = formatTokens(market.bond);
  const prize = formatTokens(
    market.bond + disputeGain(market.bond, market.feeBps),
  );
  const upheld = ruling === resolution.proposal!.outcome;
  const name = ruling === null ? "" : answerName(market, ruling);

  async function rule() {
    await act({
      market: market.address,
      build: (context) =>
        rulingInstructions(context, market, resolution, ruling!),
      pending: `Ruling ${name}`,
      success: { title: `You ruled ${name}`, detail: "The result is final" },
      messages: {
        treasury: {
          title: "This dispute can’t be ruled on",
          detail:
            "Two of the accounts it pays are the same one, which the program doesn’t allow.",
        },
      },
    });
    setReviewing(false);
  }

  return (
    <Box title="You’re the arbiter">
      <Text>
        Check the question’s rules and source, then choose the right answer. Your
        ruling is final.
      </Text>
      <Choices
        market={market}
        options={[...outcomesOf(market), "invalid"]}
        chosen={ruling}
        onChoose={setRuling}
      />
      <button
        className={`${cta} ${ruling === null ? "btn-off" : "btn-primary"}`}
        disabled={ruling === null}
        onClick={() => setReviewing(true)}
      >
        {ruling === null ? "Choose an answer" : `Rule ${name}`}
      </button>
      <ConfirmDialog
        open={reviewing}
        title={`Rule ${name}`}
        subtitle={market.metadata.question}
        note="This can’t be undone. The result is recorded in the same transaction."
        confirm="Confirm in wallet"
        busy="Recording your ruling"
        stage={stage}
        onClose={() => setReviewing(false)}
        onConfirm={rule}
      >
        <Row label="Proposer receives">
          {ruling === "invalid" ? bond : upheld ? prize : "0.00"} USDC
        </Row>
        <Row label="Disputer receives">
          {ruling === "invalid" ? bond : upheld ? "0.00" : prize} USDC
        </Row>
        <Row label="Shares pay">
          {ruling === "invalid"
            ? `$1.00 ÷ ${market.quantities.length} each`
            : `$1.00 per ${name} share`}
        </Row>
        <Row label="Network fee">0.000005 SOL</Row>
      </ConfirmDialog>
    </Box>
  );
}

/** Records an answer that can't change anymore. Anyone can. */
export function FinalizeBox({
  market,
  phase,
  resolution,
  answer,
  steps,
}: {
  market: Market;
  phase: Phase;
  resolution: Resolution | undefined;
  answer: Answer;
  steps: Step[];
}) {
  const { publicKey } = useWallet();
  const openWallets = useWalletDialog();
  const { stage, act } = useAct();
  const [reviewing, setReviewing] = useState(false);
  const name = answerName(market, answer);
  const bonds =
    phase === "undisputed"
      ? "The proposer gets their bond back."
      : phase === "expired"
        ? "The proposer and the disputer get their bonds back."
        : "";

  async function finalize() {
    await act({
      market: market.address,
      build: (context) => stepInstructions(context, market, resolution, steps),
      pending: "Recording the result",
      success: { title: `Final: ${name}`, detail: "Redeeming is open" },
    });
    setReviewing(false);
  }

  return (
    <Box title="Record the result">
      <Text>
        The answer can’t change anymore, but someone has to record it on Solana.
        Anyone can, and it only costs the network fee. {bonds}
      </Text>
      <button
        className={`${cta} btn-primary`}
        onClick={publicKey ? () => setReviewing(true) : openWallets}
      >
        {publicKey ? `Record ${name} as final` : "Connect wallet"}
      </button>
      <ConfirmDialog
        open={reviewing}
        title="Record the result"
        subtitle={market.metadata.question}
        confirm="Confirm in wallet"
        busy="Recording the result"
        stage={stage}
        onClose={() => setReviewing(false)}
        onConfirm={finalize}
      >
        <Row label="Final answer">{name}</Row>
        <Row label="You pay">Only the network fee</Row>
        <Row label="Network fee">0.000005 SOL</Row>
      </ConfirmDialog>
    </Box>
  );
}

/** What the creator gets back once everyone who is owed is covered. */
export function CreatorBox({
  market,
  answer,
}: {
  market: Market;
  answer: Answer;
}) {
  const { stage, act } = useAct();
  const vault = useVaultBalance(market);
  const [reviewing, setReviewing] = useState(false);
  const reserved = owed(market.quantities, answer);
  const free =
    vault === undefined ? undefined : vault > reserved ? vault - reserved : 0n;

  async function withdraw() {
    await act({
      market: market.address,
      build: (context) => withdrawInstructions(context, market),
      pending: "Withdrawing your liquidity",
      success: {
        title: "Liquidity withdrawn",
        detail: `Received ${formatTokens(free ?? 0n)} USDC`,
      },
    });
    setReviewing(false);
  }

  return (
    <Box title="Your liquidity">
      <Text>
        You created this market. What winners aren’t owed goes back to you.
      </Text>
      <dl className="grid gap-2.5 text-sm">
        <Row label="Kept for holders">{formatTokens(reserved)} USDC</Row>
        <Row label="Yours to withdraw">
          {free === undefined ? (
            <Skeleton className="h-4 w-24" />
          ) : (
            <span className={free > 0n ? "text-ok" : ""}>
              {formatTokens(free)} USDC
            </span>
          )}
        </Row>
      </dl>
      <button
        className={`${cta} ${free ? "btn-primary" : "btn-off"}`}
        disabled={!free}
        onClick={() => setReviewing(true)}
      >
        {free === 0n ? "Nothing left to withdraw" : "Withdraw liquidity"}
      </button>
      <ConfirmDialog
        open={reviewing}
        title="Withdraw your liquidity"
        subtitle={market.metadata.question}
        confirm="Confirm in wallet"
        busy="Withdrawing your liquidity"
        stage={stage}
        onClose={() => setReviewing(false)}
        onConfirm={withdraw}
      >
        <Row label="You receive">
          <span className="text-ok">{formatTokens(free ?? 0n)} USDC</span>
        </Row>
        <Row label="Stays for holders">{formatTokens(reserved)} USDC</Row>
        <Row label="Network fee">0.000005 SOL</Row>
      </ConfirmDialog>
    </Box>
  );
}

/** The wallet's shares, and what they pay under each answer. */
export function SharesBox({
  market,
  phase,
  settled,
}: {
  market: Market;
  phase: Phase;
  settled: { answer: Answer; steps: Step[] } | null;
}) {
  const { publicKey } = useWallet();
  const openWallets = useWalletDialog();
  const shares = useShares(market);
  const [claim, setClaim] = useState<Claim | null>(null);
  const held = (shares ?? []).flatMap((amount, outcome) =>
    amount ? [{ amount, outcome }] : [],
  );
  const count = market.quantities.length;

  return (
    <Box title="Your position">
      {!publicKey ? (
        <>
          <Text>Connect your wallet to see your shares in this market.</Text>
          <button className="btn btn-ghost" onClick={openWallets}>
            Connect wallet
          </button>
        </>
      ) : !shares ? (
        <HoldingSkeleton />
      ) : held.length === 0 ? (
        <Text>You don’t hold any shares in this market.</Text>
      ) : (
        held.map(({ amount, outcome }) => {
          const name = answerName(market, outcome);
          const pays =
            settled && payout(count, settled.answer, outcome, amount);
          return (
            <div
              key={outcome}
              className="grid gap-4 border-line not-first-of-type:border-t not-first-of-type:pt-4"
            >
              <p className="flex items-baseline gap-2.5">
                <span
                  className={`num text-[52px] ${answerColor(market, outcome)}`}
                >
                  {formatShares(amount)}
                </span>
                <span className="text-slate">{name} shares</span>
              </p>
              <dl className="grid gap-2.5 text-sm">
                {settled ? (
                  <>
                    <Row label="Each share redeems for">
                      {settled.answer === "invalid"
                        ? `$1.00 ÷ ${count}`
                        : pays
                          ? "$1.00"
                          : "$0.00"}
                    </Row>
                    <Row label="You receive">
                      <span className={pays ? "text-ok" : ""}>
                        {formatTokens(pays!)} USDC
                      </span>
                    </Row>
                  </>
                ) : (
                  <>
                    <Row label={`If ${name} is final`}>
                      <span className="text-ok">
                        You redeem {formatUsd(amount)}
                      </span>
                    </Row>
                    <Row
                      label={
                        count === 2
                          ? `If ${answerName(market, 1 - outcome)} is final`
                          : "If another answer is final"
                      }
                    >
                      You redeem $0.00
                    </Row>
                  </>
                )}
              </dl>
              {pays ? (
                <>
                  <button
                    className={`${cta} btn-yes-solid`}
                    onClick={() =>
                      setClaim({
                        market,
                        outcome,
                        amount,
                        payout: pays,
                        ...settled!,
                      })
                    }
                  >
                    Redeem {formatUsd(pays)}
                  </button>
                  <span className="text-[13px] text-slate">
                    Your {formatShares(amount)} {name} shares are burned and the
                    USDC goes to your wallet.
                  </span>
                </>
              ) : settled ? (
                <span className="text-[13px] text-slate">
                  {name} didn’t win, so these shares pay nothing.
                </span>
              ) : (
                <>
                  <button className={`${cta} btn-off !bg-fog`} disabled>
                    Redeem {formatUsd(amount)}
                  </button>
                  <span className="flex items-center gap-2 text-[13px] text-slate">
                    <Icon name="clock" size={15} />
                    {phase === "disputed"
                      ? "Redeem opens after the arbiter rules."
                      : "Redeem opens when the result is final."}
                  </span>
                </>
              )}
            </div>
          );
        })
      )}
      <RedeemDialog claim={claim} onClose={() => setClaim(null)} />
    </Box>
  );
}
