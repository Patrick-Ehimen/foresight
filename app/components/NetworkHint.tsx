/** Shown while the wallet is open: on mainnet it says the transaction fails. */
export function NetworkHint() {
  return (
    <p className="-mt-2 rounded-[14px] bg-amber-soft px-4 py-3 text-[13px] text-[#7a5214]">
      <b className="font-bold text-[#5c3d0e]">Wallet showing a warning?</b>{" "}
      Cancel there and switch it to Solana devnet. In Phantom: Settings,
      Developer Settings, Testnet Mode.
    </p>
  );
}
