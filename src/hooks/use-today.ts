import { useSyncExternalStore } from "react";
import { getToday } from "@/lib/due-date";

const noSubscription = () => () => {};

/** The reader's current day. Null while the page is rendered on the server, which does not know it. */
export function useToday(): string | null {
  return useSyncExternalStore(noSubscription, () => getToday(), () => null);
}
