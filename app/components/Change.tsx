import { Skeleton } from "./Skeleton";

/** "+5.2 today", in percentage points. Undefined while loading. */
export function Change({ points }: { points: number | null | undefined }) {
  if (points === undefined) return <Skeleton className="my-1 h-3.5 w-20" />;
  if (points === null) return null;
  const rounded = Math.round(points * 10) / 10;
  if (rounded === 0) {
    return <span className="text-sm text-slate">No change today</span>;
  }
  return (
    <span
      className={`text-sm font-semibold ${rounded > 0 ? "text-ok" : "text-no-ink"}`}
    >
      {rounded > 0 ? "+" : "−"}
      {Math.abs(rounded).toFixed(1)} today
    </span>
  );
}
