"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { MotionConfig } from "motion/react";
import { ConnectionBanner } from "@/components/pwa/connection-banner";
import { InstallSheet } from "@/components/pwa/install-sheet";
import { ThemeColorSync } from "@/components/pwa/theme-color-sync";
import { UpdatePrompt } from "@/components/pwa/update-prompt";
import { useInstallApp } from "@/hooks/use-install-app";
import { useServiceWorker } from "@/hooks/use-service-worker";

interface PwaContextValue {
  /** False when the app is already installed or this browser cannot install it. */
  canInstall: boolean;
  /** Explains the benefits first. Used when MeetLog itself suggests installing. */
  openInstallSheet: () => void;
  /** Goes straight to the browser's dialog when there is one. Used by the install buttons. */
  install: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);

export function usePwa(): PwaContextValue {
  const context = useContext(PwaContext);
  if (!context) throw new Error("usePwa must be used within PwaProvider");
  return context;
}

/** Everything the installed app needs on every page. */
export function PwaProvider({ children }: { children: React.ReactNode }) {
  const { method, promptInstall } = useInstallApp();
  const { updateReady, applyUpdate } = useServiceWorker();
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  const openInstallSheet = useCallback(() => setIsSheetOpen(true), []);
  const install = useCallback(() => {
    if (method === "prompt") void promptInstall();
    else setIsSheetOpen(true);
  }, [method, promptInstall]);

  const value = useMemo(
    () => ({ canInstall: method !== null, openInstallSheet, install }),
    [method, openInstallSheet, install],
  );

  return (
    <PwaContext.Provider value={value}>
      <MotionConfig reducedMotion="user">
        {children}
        <ThemeColorSync />
        <ConnectionBanner />
        <UpdatePrompt isReady={updateReady} onUpdate={applyUpdate} />
        <InstallSheet
          isOpen={isSheetOpen && method !== null}
          onOpenChange={setIsSheetOpen}
          method={method}
          onInstall={promptInstall}
        />
      </MotionConfig>
    </PwaContext.Provider>
  );
}
