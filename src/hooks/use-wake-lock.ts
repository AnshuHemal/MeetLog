import { useEffect } from "react";

/** Keeps the screen on while active. Phones pause recording and uploads when the screen locks. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;

    let lock: WakeLockSentinel | null = null;
    let stopped = false;

    async function acquire() {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) await next.release();
        else lock = next;
      } catch {
        // Refused, for example in battery saver mode. Recording still works without it.
      }
    }

    acquire();
    document.addEventListener("visibilitychange", acquire); // Leaving the app releases the lock
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
