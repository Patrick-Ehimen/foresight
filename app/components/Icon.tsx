/** The line icons used in the mockups, on a 24-unit grid. */
const paths = {
  search: "M4 11a7 7 0 1 0 14 0 7 7 0 1 0-14 0m16 9-3.5-3.5",
  close: "M6 6l12 12M18 6 6 18",
  check: "M20 6 9 17l-5-5",
  right: "M5 12h14M13 6l6 6-6 6",
  back: "m15 18-6-6 6-6",
  down: "m6 9 6 6 6-6",
  shield: "M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z",
  shieldCheck:
    "M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Zm-3 9 2 2 4-4",
  clock: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m9-5v5l3 2",
  alert: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m9-4v5m0 3.5h.01",
  calendar:
    "M6 5h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3m-3 5h18M8 3v4m8-4v4",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  people:
    "M5.5 8a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7m3 3.3c1.4.9 2.2 2.6 2.5 5.2",
  help: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m6.5-2.5c.4-1.2 1.4-1.8 2.6-1.8 1.5 0 2.6.9 2.6 2.2 0 2.4-3.2 2.1-3.2 4.3M12 17h.01",
  wallet:
    "M6 6h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3m10 7h2M3 10h18",
  pulse: "M3 12h4l3-8 4 16 3-8h4",
  plus: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m9-4v8m-4-4h8",
  grid: "M5 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m11 0h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M5 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2m11 0h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2",
};

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 16,
  weight = 2,
  className,
}: {
  name: IconName;
  size?: number;
  weight?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={`flex-none ${className ?? ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle
        cx="16"
        cy="16"
        r="14"
        fill="none"
        stroke="#161821"
        strokeWidth="2.4"
      />
      <path d="M2 16A14 14 0 0 0 30 16Z" fill="#2e4bf5" />
      <circle cx="16" cy="11" r="3.2" fill="#161821" />
    </svg>
  );
}
