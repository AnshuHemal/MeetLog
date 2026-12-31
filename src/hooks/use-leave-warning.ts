import { useEffect } from "react";
import { confirmLeaving, setLeaveQuestion } from "@/lib/leave-guard";

/**
 * Asks before something would be lost: when the page is closed or reloaded, and also when a
 * link inside the app is tapped if a question is given.
 */
export function useLeaveWarning(active: boolean, linkQuestion?: string): void {
  useEffect(() => {
    if (!active) return;
    setLeaveQuestion(linkQuestion ?? null);

    const warnOnUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const warnOnLink = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest("a[href]");
      if (!link || confirmLeaving()) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener("beforeunload", warnOnUnload);
    document.addEventListener("click", warnOnLink, true); // Before Next.js handles the link
    return () => {
      setLeaveQuestion(null);
      window.removeEventListener("beforeunload", warnOnUnload);
      document.removeEventListener("click", warnOnLink, true);
    };
  }, [active, linkQuestion]);
}
