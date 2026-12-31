"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

interface SegmentsProps<Value extends string> {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  size?: "sm" | "default";
}

/** A few choices side by side, of which one is always on. */
export function Segments<Value extends string>({ label, options, value, onChange, size = "default" }: SegmentsProps<Value>) {
  const id = useId();

  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full rounded-xl border border-border bg-muted/50 p-1">
      {options.map((option) => {
        const isOn = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isOn}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative whitespace-nowrap rounded-lg font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm",
              isOn ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {isOn && (
              <motion.span
                layoutId={id}
                transition={{ type: "spring", stiffness: 480, damping: 36 }}
                className="absolute inset-0 rounded-lg border border-border bg-card shadow-xs"
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
