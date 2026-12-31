"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

export interface ColumnSeries {
  label: string;
  /** Tailwind background class. */
  color: string;
}

export interface Column {
  key: string;
  /** Below the column. */
  label: string;
  /** Above the values when the column is touched. */
  title: string;
  /** One number per series, from the bottom up. */
  values: number[];
  /** The values in words, one per series. */
  details: string[];
}

interface ColumnChartProps {
  columns: Column[];
  series: ColumnSeries[];
  /** Possible distances between the lines of the scale, from small to large. */
  steps: number[];
  formatTick: (value: number) => string;
  /** What the numbers are, for people who hear the chart instead of seeing it. */
  caption: string;
}

/** Taller where the page is wide. */
const PLOT_HEIGHT = "h-44 @4xl/page:h-64";
const MAX_LINES = 4;
/** Between the parts of one column. */
const GAP = 2;

/** Stacked columns over time. Every column can be hovered, tapped or reached with the keyboard. */
export function ColumnChart({ columns, series, steps, formatTick, caption }: ColumnChartProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const totals = columns.map(({ values }) => values.reduce((sum, value) => sum + value, 0));
  const highest = Math.max(...totals);
  const step = steps.find((size) => highest / size <= MAX_LINES) ?? Math.ceil(highest / MAX_LINES);
  const lineCount = Math.max(1, Math.ceil(highest / step));
  const top = lineCount * step;

  const activeIndex = columns.findIndex(({ key }) => key === activeKey);
  const active = columns[activeIndex];
  const position = (activeIndex + 0.5) / columns.length;
  const labelEvery = columns.length > 6 ? 3 : 1; // On narrow charts, where not all fit next to each other

  return (
    <figure className="@container/chart mt-auto">
      {series.length > 1 && (
        <div aria-hidden className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {series.map(({ label, color }) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-[3px]", color)} />
              {label}
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <div aria-hidden className={cn("relative w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground", PLOT_HEIGHT)}>
          {Array.from({ length: lineCount + 1 }, (_, line) => (
            <span key={line} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${100 - (line / lineCount) * 100}%` }}>
              {formatTick(line * step)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <div aria-hidden className={cn("absolute inset-x-0 top-0", PLOT_HEIGHT)}>
            {Array.from({ length: lineCount + 1 }, (_, line) => (
              <span key={line} className="absolute inset-x-0 h-px bg-border" style={{ top: `${(line / lineCount) * 100}%` }} />
            ))}
          </div>

          <div className="relative flex" onPointerLeave={() => setActiveKey(null)}>
            {columns.map(({ key, label, title, values, details }, index) => (
              <button
                key={key}
                type="button"
                aria-label={`${title}: ${details.join(", ")}`}
                onPointerEnter={() => setActiveKey(key)}
                onFocus={() => setActiveKey(key)}
                onBlur={() => setActiveKey(null)}
                onClick={() => setActiveKey(key)}
                className="group flex min-w-0 flex-1 flex-col items-center rounded-md outline-none focus-visible:bg-primary/10"
              >
                <span className={cn("flex w-full flex-col-reverse items-center rounded-t-md transition-colors", PLOT_HEIGHT, key === activeKey && "bg-muted-foreground/10")}>
                  {values.map((value, i) =>
                    value > 0 ? (
                      <motion.span
                        key={series[i].label}
                        initial={{ height: 0 }}
                        animate={{ height: `max(${GAP + 2}px, ${(value / top) * 100}%)` }}
                        transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1], delay: index * 0.015 }}
                        // The gap to the part below is taken from this part, so the total height stays true.
                        style={{ paddingBottom: values.slice(0, i).some((below) => below > 0) ? GAP : 0 }}
                        className="block w-3/5 max-w-6 shrink-0 @2xl/chart:max-w-8"
                      >
                        <span className={cn("block h-full", series[i].color, values.slice(i + 1).every((above) => above === 0) && "rounded-t")} />
                      </motion.span>
                    ) : null,
                  )}
                </span>
                <span aria-hidden className={cn("mt-2 h-4 whitespace-nowrap text-[11px] leading-4", key === activeKey ? "font-medium text-foreground" : "text-muted-foreground")}>
                  <span className={cn((columns.length - 1 - index) % labelEvery !== 0 && "hidden @2xl/chart:inline")}>{label}</span>
                </span>
              </button>
            ))}
          </div>

          <AnimatePresence>
            {active && (
              <motion.div
                aria-hidden
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="pointer-events-none absolute top-0 z-10 w-max max-w-52 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg"
                style={{ left: `${position * 100}%`, x: `${-position * 100}%`, y: -8 }}
              >
                <p className="text-muted-foreground">{active.title}</p>
                {active.details.map((detail, i) => (
                  <p key={i} className="mt-1 flex items-center gap-2 font-semibold text-foreground">
                    <span className={cn("h-0.5 w-3 rounded-full", series[i]?.color ?? "invisible")} />
                    {detail}
                  </p>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}
