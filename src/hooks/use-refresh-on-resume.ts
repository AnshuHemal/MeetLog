import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { RESUME_REFRESH_AFTER_MS } from "@/config/pwa";

/** Loads fresh data when the app is reopened. An installed app has no reload button. */
export function useRefreshOnResume(): void {
  const router = useRouter();

  useEffect(() => {
    let hiddenAt = 0;

    function handleVisibility() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else if (hiddenAt && Date.now() - hiddenAt >= RESUME_REFRESH_AFTER_MS && navigator.onLine) {
        router.refresh();
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [router]);
}
