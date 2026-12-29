"use client";

import { useConnection } from "@solana/wallet-adapter-react";
import { useMemo } from "react";

import { createProgram } from "@/lib/program";

export function useProgram() {
  const { connection } = useConnection();
  return useMemo(() => createProgram(connection), [connection]);
}
