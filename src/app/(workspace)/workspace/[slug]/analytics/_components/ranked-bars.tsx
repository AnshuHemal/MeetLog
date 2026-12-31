"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { QUIET_COLOR } from "./format";

const SHOWN_AT_FIRST = 6;

export interface RankedItem {
  key: string;
  label: string;
  detail?: string;
  value: number;
  valueLabel: string;
  /** For groups that are not a person, such as "Nobody". */
  isMuted?: boolean;
}

/** Bars from the largest to the smallest, with the value at the end. */
export function RankedBars({ items }: { items: RankedItem[] }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const highest = Math.max(...items.map(({ value }) => value));
  const hiddenCount = items.length - SHOWN_AT_FIRST;

  return (
    <div>
      <ul className="space-y-4">
        {(isExpanded ? items : items.slice(0, SHOWN_AT_FIRST)).map(({ key, label, detail, value, valueLabel, isMuted }) => (
          <li key={key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className={cn("truncate", isMuted ? "text-muted-foreground" : "font-medium text-foreground")}>{label}</span>
                {detail && <span className="shrink-0 text-xs text-muted-foreground">{detail}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">{valueLabel}</span>
            </div>
            <div className="mt-1.5 h-2">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `max(4px, ${(value / highest) * 100}%)` }}
                transition={{ duration: 0.45, ease: [0.25, 0.1, 0.25, 1] }}
                className={cn("h-full rounded-r", isMuted ? QUIET_COLOR : "bg-primary")}
              />
            </div>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && (
        <Button variant="ghost" size="sm" className="mt-3 w-full text-xs text-muted-foreground" onClick={() => setIsExpanded(!isExpanded)}>
          {isExpanded ? "Show fewer" : `Show ${hiddenCount} more`}
        </Button>
      )}
    </div>
  );
}
