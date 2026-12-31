import { formatMinutes } from "@/lib/time-utils";
import type { Bucket, Period } from "@/lib/analytics/summary";

/** For everything beside the one thing a chart is about. Solid, so that no lines show through. */
export const QUIET_COLOR = "bg-[color-mix(in_oklab,var(--muted-foreground)_50%,var(--card))]";

/** "2h 5m", without seconds. Something very short is still shown as a minute. */
export const formatHours = (seconds: number) => formatMinutes(seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0);

/** The name of a column: "Oct" for a month, "6 Oct" for the week that starts then. */
export function formatBucket({ start }: Bucket, { unit }: Period): string {
  return start.toLocaleDateString(undefined, unit === "month" ? { month: "short" } : { day: "numeric", month: "short" });
}

/** The full name: "October 2026", or "6 Oct – 12 Oct 2026". */
export function formatBucketTitle({ start, end }: Bucket, { unit }: Period): string {
  if (unit === "month") return start.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  return formatRange(start, new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1));
}

/** "5 Oct – 31 Dec 2026". The first year is only written when it is another one. */
export function formatRange(from: Date, to: Date): string {
  const year = from.getFullYear() === to.getFullYear() ? undefined : "numeric";
  const first = from.toLocaleDateString(undefined, { day: "numeric", month: "short", year });
  return `${first} – ${to.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}
