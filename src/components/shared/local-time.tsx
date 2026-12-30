"use client";

import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

/**
 * Shows a formatted date or time in the reader's own time zone. The server does not know that
 * zone, so it leaves the space empty and the browser fills it in. Without this the two disagree
 * and React has to rebuild the page.
 */
export function LocalTime({ children, className }: { children: string; className?: string }) {
  const isBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  return <span className={className}>{isBrowser ? children : "\u00A0"}</span>;
}
