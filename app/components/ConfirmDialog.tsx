"use client";

import type { ReactNode } from "react";

import type { SendStage } from "@/hooks/useSend";

import { CloseButton, Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { NetworkHint } from "./NetworkHint";

/** What a transaction will do, before the wallet asks to sign it. */
export function ConfirmDialog({
  open,
  title,
  subtitle,
  children,
  note,
  confirm,
  busy,
  stage,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  subtitle: string;
  /** `Row`s with the amounts. */
  children: ReactNode;
  /** The one thing to know before signing. */
  note?: ReactNode;
  confirm: string;
  /** Shown while the transaction is on its way. */
  busy: string;
  stage: SendStage;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      // Closing can't stop a transaction the wallet already has.
      onClose={onClose}
      labelledBy="confirm-title"
      className="m-auto w-[480px] max-w-[calc(100vw-28px)] rounded-3xl p-5 shadow-[0_24px_64px_rgb(22_24_33/0.22)] md:p-7"
    >
      <div className="grid gap-[22px]">
        <div>
          <div className="flex items-center justify-between">
            <h2
              id="confirm-title"
              className="text-[21px] font-[650] tracking-[-0.02em]"
            >
              {title}
            </h2>
            <CloseButton onClick={onClose} />
          </div>
          <p className="mt-2 text-sm text-slate">{subtitle}</p>
        </div>
        <dl className="grid gap-[11px] text-sm">{children}</dl>
        {note && (
          <div className="grid grid-cols-[20px_1fr] gap-3 rounded-[14px] border border-line px-4 py-3.5 text-[13.5px] text-body">
            <Icon name="shieldCheck" size={20} className="text-yes" />
            <span>{note}</span>
          </div>
        )}
        {stage === "idle" ? (
          <div className="grid grid-cols-[1fr_2fr] gap-2.5">
            <button
              className="btn btn-ghost !h-[54px] !text-base"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="btn btn-yes-solid !h-[54px] !text-base"
              onClick={onConfirm}
            >
              {confirm}
            </button>
          </div>
        ) : (
          <button
            disabled
            className={`btn !h-[54px] !text-base ${stage === "signing" ? "btn-yes" : "btn-primary"}`}
          >
            <span className="spin" />
            {stage === "signing" ? "Approve in your wallet" : busy}
          </button>
        )}
        {stage === "signing" && <NetworkHint />}
        <p className="-mt-2 text-center text-[12.5px] text-slate">
          Your wallet will ask you to approve one transaction.
        </p>
      </div>
    </Dialog>
  );
}
