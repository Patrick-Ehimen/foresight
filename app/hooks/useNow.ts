"use client";

import { useSyncExternalStore } from "react";

function clock(step: number) {
  return {
    subscribe(onChange: () => void) {
      const timer = setInterval(onChange, step * 1000);
      return () => clearInterval(timer);
    },
    now: () => Math.floor(Date.now() / 1000 / step) * step,
  };
}

const slow = clock(10);
const fast = clock(1);

/** Unix time in seconds, updated every 10. Zero while prerendering. */
export const useNow = () =>
  useSyncExternalStore(slow.subscribe, slow.now, () => 0);

/** Unix time in seconds, updated every second, for countdowns. */
export const useSeconds = () =>
  useSyncExternalStore(fast.subscribe, fast.now, () => 0);
