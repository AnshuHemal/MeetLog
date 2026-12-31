"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toLocalInput } from "@/lib/meeting-details/format";

interface HeldAtFieldProps {
  id: string;
  label: string;
  /** As in <input type="datetime-local">. */
  value: string;
  onChange: (value: string) => void;
  /** A guess that is only used when the person taps it: a wrong date is worse than none. */
  suggestion?: string | null;
  hint?: string;
  disabled?: boolean;
}

/** When a meeting began. */
export function HeldAtField({ id, label, value, onChange, suggestion, hint, disabled }: HeldAtFieldProps) {
  const [now] = useState(() => toLocalInput(new Date()));

  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="text-sm font-semibold">{label}</Label>
      <Input
        id={id}
        type="datetime-local"
        value={value}
        max={now}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="block h-11 bg-card text-base md:h-9 md:text-sm dark:scheme-dark"
      />
      {suggestion && !value && (
        <button
          type="button"
          onClick={() => onChange(suggestion)}
          disabled={disabled}
          className="min-h-9 max-w-full truncate rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 md:min-h-7"
        >
          {new Date(suggestion).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}, from the file
        </button>
      )}
      {hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}
    </div>
  );
}
