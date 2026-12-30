import { useEffect } from "react";

/**
 * Asks before something would be lost: when the page is closed or reloaded, and also when a
 * link inside the app is tapped if a question is given.
 */
export function useLeaveWarning(active: boolean, linkQuestion?: string): void {
  useEffect(() => {
    if (!active) return;

    const warnOnUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const warnOnLink = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest("a[href]");
      if (!link || !linkQuestion || window.confirm(linkQuestion)) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener("beforeunload", warnOnUnload);
    document.addEventListener("click", warnOnLink, true); // Before Next.js handles the link
    return () => {
      window.removeEventListener("beforeunload", warnOnUnload);
      document.removeEventListener("click", warnOnLink, true);
    };
  }, [active, linkQuestion]);
}
