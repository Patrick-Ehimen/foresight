"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { Icon } from "./Icon";
import { ToastOutlet } from "./Toasts";

/** A modal. Closes on Escape, on its close button and on a click outside. */
export function Dialog({
  open,
  onClose,
  labelledBy,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={`bg-paper text-ink ${className}`}
      onClose={(event) => {
        // React also passes on the close of a dialog inside this one.
        if (event.target === event.currentTarget) onClose();
      }}
      onClick={(event) => {
        // The backdrop belongs to the dialog element; content is its children.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open && (
        <>
          {children}
          <ToastOutlet />
        </>
      )}
    </dialog>
  );
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClick}
      className="grid size-[34px] place-items-center rounded-full bg-fog text-slate"
    >
      <Icon name="close" size={14} weight={2.6} />
    </button>
  );
}
