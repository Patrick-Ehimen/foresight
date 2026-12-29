"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";

import { formatDateTime, formatShortDate } from "@/lib/format";

/** A price from this time until the next point. */
export type Point = { time: number; chance: number };

/** The size of an element, so SVG text isn't stretched. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Steps, not slopes: a price holds until the next trade changes it. */
function stepPath(
  points: Point[],
  x: (time: number) => number,
  y: (chance: number) => number,
  end: number,
) {
  let path = "";
  for (const { time, chance } of points) {
    const at = `${x(time).toFixed(1)}`;
    path += path ? `H${at}V${y(chance).toFixed(1)}` : `M${at},${y(chance).toFixed(1)}`;
  }
  return `${path}H${x(end).toFixed(1)}`;
}

/** The page's clock ticks every few seconds, so a trade can be ahead of it. */
const chartEnd = (points: Point[], now: number) =>
  Math.max(now, points[points.length - 1].time);

/** The small chart on the featured market, zoomed to its range. */
export function Sparkline({ points, now }: { points: Point[]; now: number }) {
  const end = chartEnd(points, now);
  const [ref, { width, height }] = useSize();
  const chances = points.map(({ chance }) => chance);
  const low = Math.min(...chances) - 0.03;
  const high = Math.max(...chances) + 0.03;
  const start = points[0].time;
  const path = stepPath(
    points,
    (time) => ((time - start) / Math.max(1, end - start)) * width,
    (chance) => (1 - (chance - low) / (high - low)) * height,
    end,
  );
  return (
    <div ref={ref} className="min-h-[220px] flex-1">
      {width > 0 && (
        <svg width={width} height={height} className="absolute" aria-hidden>
          <path d={`${path}V${height}H0Z`} className="fill-yes/8" />
          <path d={path} className="fill-none stroke-yes stroke-2" />
        </svg>
      )}
    </div>
  );
}

/** Room for the labels: right of the plot, and below it. */
const RIGHT = 44;
const BOTTOM = 26;

export function PriceChart({
  points,
  now,
  outcome,
}: {
  points: Point[];
  now: number;
  outcome: string;
}) {
  const end = chartEnd(points, now);
  const [ref, size] = useSize();
  const [hovered, setHovered] = useState<number | null>(null);
  const width = Math.max(0, size.width - RIGHT);
  const height = Math.max(0, size.height - BOTTOM);
  const start = points[0].time;
  const span = Math.max(1, end - start);

  const x = (time: number) => ((time - start) / span) * width;
  const y = (chance: number) => (1 - chance) * height;
  const path = stepPath(points, x, y, end);
  const last = points[points.length - 1];

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    const ratio = Math.min(1, Math.max(0, (event.clientX - left) / width));
    setHovered(start + ratio * span);
  };
  const marker =
    hovered === null
      ? null
      : {
          time: hovered,
          chance: (points.findLast(({ time }) => time <= hovered) ?? last)
            .chance,
        };

  // Under two days, dates alone would repeat.
  const label = (time: number) =>
    span < 2 * 86_400
      ? new Date(time * 1000).toISOString().slice(11, 16)
      : formatShortDate(time);
  const ticks = size.width < 500 ? 3 : 5;

  return (
    <div ref={ref} className="relative h-[200px] md:h-[300px]">
      {width > 0 && (
        <svg
          width={size.width}
          height={size.height}
          className="absolute touch-pan-y overflow-visible"
          role="img"
          aria-label={`Chance of ${outcome} over time, now ${Math.round(last.chance * 100)}%`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHovered(null)}
        >
          {[0, 25, 50, 75, 100].map((percent) => (
            <g key={percent}>
              <line
                x2={width}
                y1={y(percent / 100)}
                y2={y(percent / 100)}
                className="stroke-line"
                strokeDasharray={percent === 50 ? undefined : "3 5"}
              />
              <text
                x={width + 10}
                y={y(percent / 100) + 4}
                className="fill-faint text-xs"
              >
                {percent}%
              </text>
            </g>
          ))}
          {Array.from({ length: ticks }, (_, index) => (
            <text
              key={index}
              x={(index / (ticks - 1)) * width}
              y={height + 22}
              textAnchor={
                index === 0 ? "start" : index === ticks - 1 ? "end" : "middle"
              }
              className="fill-faint text-xs"
            >
              {label(start + (index / (ticks - 1)) * span)}
            </text>
          ))}
          <path d={`${path}V${height}H0Z`} className="fill-yes/7" />
          <path
            d={path}
            className="fill-none stroke-yes"
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
          <circle
            cx={width}
            cy={y(last.chance)}
            r={4}
            className="fill-yes"
          />
          {marker && (
            <>
              <line
                x1={x(marker.time)}
                x2={x(marker.time)}
                y2={height}
                className="stroke-ink/25"
              />
              <circle
                cx={x(marker.time)}
                cy={y(marker.chance)}
                r={5.5}
                className="fill-paper stroke-yes"
                strokeWidth={2.5}
              />
            </>
          )}
        </svg>
      )}
      {marker && (
        <div
          className="pointer-events-none absolute rounded-[10px] bg-ink px-3 py-2 text-[12.5px] leading-[1.35] whitespace-nowrap text-white"
          style={{
            top: Math.max(0, y(marker.chance) - 60),
            // Flips to the other side before it would leave the chart.
            ...(x(marker.time) > width - 170
              ? { right: size.width - x(marker.time) + 12 }
              : { left: x(marker.time) + 12 }),
          }}
        >
          {formatDateTime(marker.time)}
          <br />
          <b className="text-lg font-bold [font-stretch:62%]">
            {Math.round(marker.chance * 100)}%
          </b>{" "}
          {outcome}
        </div>
      )}
    </div>
  );
}
