"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { Icon } from "./Icon";

export type Toast = {
  kind: "pending" | "success" | "failure" | "neutral";
  title: string;
  detail: string;
  /** Link to the transaction. */
  href?: string;
};

const VISIBLE_MS = 8_000;

const ToastContext = createContext<(toast: Toast) => void>(() => {});
const CurrentToast = createContext<{ toast: Toast | null; close: () => void }>({
  toast: null,
  close: () => {},
});

/** Shows a notification, replacing the current one. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);

  const show = useCallback((next: Toast) => {
    setToast(next);
    if (next.kind === "pending") return;
    setTimeout(
      () => setToast((current) => (current === next ? null : current)),
      VISIBLE_MS,
    );
  }, []);

  const current = useMemo(
    () => ({ toast, close: () => setToast(null) }),
    [toast],
  );

  return (
    <ToastContext value={show}>
      <CurrentToast value={current}>
        {children}
        <ToastOutlet />
      </CurrentToast>
    </ToastContext>
  );
}

/**
 * Where the notification appears. Open dialogs have one too: a modal covers
 * the rest of the page and makes it unclickable, whatever its z-index.
 */
export function ToastOutlet() {
  const { toast, close } = useContext(CurrentToast);
  return (
    <div
      role="status"
      className="fixed inset-x-3.5 top-3.5 z-50 md:inset-x-auto md:top-auto md:right-6 md:bottom-6 md:w-[400px]"
    >
      {toast && <ToastCard toast={toast} onClose={close} />}
    </div>
  );
}

function ToastCard({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const { kind, title, detail, href } = toast;
  const dark = kind === "pending" || kind === "success";
  const icon = {
    pending: (
      <span className="grid size-8 place-items-center rounded-full bg-[#8a9bff]/20 text-[#8a9bff]">
        <span className="spin !size-4" />
      </span>
    ),
    success: (
      <span className="grid size-8 place-items-center rounded-full bg-ok">
        <Icon name="check" weight={3} />
      </span>
    ),
    failure: (
      <span className="grid size-8 place-items-center rounded-full bg-no-soft text-no">
        <Icon name="alert" weight={2.6} />
      </span>
    ),
    neutral: (
      <span className="grid size-8 place-items-center rounded-full bg-fog text-slate">
        <Icon name="close" weight={2.6} />
      </span>
    ),
  }[kind];

  return (
    <div
      className={`grid grid-cols-[32px_1fr_auto] items-center gap-x-3 gap-y-3 overflow-hidden rounded-[18px] px-4 py-3.5 text-[13.5px] shadow-[0_12px_30px_rgb(22_24_33/0.25)] ${
        dark
          ? "bg-ink text-white"
          : `border border-l-4 border-line bg-paper ${kind === "failure" ? "border-l-no" : "border-l-line-strong"}`
      }`}
    >
      {icon}
      <div>
        <b className="block text-[14.5px] font-semibold">{title}</b>
        <span className={dark ? "text-[#b9bcc8]" : "text-slate"}>{detail}</span>
      </div>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="text-[13px] font-semibold"
        >
          View
        </a>
      ) : (
        kind !== "pending" && (
          <button className="text-[13px] font-semibold" onClick={onClose}>
            Dismiss
          </button>
        )
      )}
      {kind === "pending" && (
        <span className="col-span-3 h-[3px] overflow-hidden rounded-sm bg-white/15">
          <span className="progress block h-full w-1/2 animate-[progress_1.4s_ease-in-out_infinite] bg-[#8a9bff]" />
        </span>
      )}
    </div>
  );
}
