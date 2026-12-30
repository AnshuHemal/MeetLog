import { useCallback, useState, useSyncExternalStore } from "react";
import { INSTALL_EVENT_READY } from "@/config/pwa";
import { useMediaQuery } from "@/hooks/use-media-query";

/** Chrome's install event. It is not part of the standard TypeScript types. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Set by InstallEventCapture, because the event can fire before React starts. */
    meetlogInstallEvent?: BeforeInstallPromptEvent | null;
  }
}

/**
 * How this browser can install the app:
 * - "prompt": it has its own install dialog that we can open
 * - "ios" and "menu": the person has to use the browser's share sheet or menu
 * - null: already installed, or not possible here
 */
export type InstallMethod = "prompt" | "ios" | "menu" | null;

function subscribe(onChange: () => void) {
  function handleInstalled() {
    window.meetlogInstallEvent = null;
    onChange();
  }
  window.addEventListener(INSTALL_EVENT_READY, onChange);
  window.addEventListener("appinstalled", handleInstalled);
  return () => {
    window.removeEventListener(INSTALL_EVENT_READY, onChange);
    window.removeEventListener("appinstalled", handleInstalled);
  };
}

function detectMethod(): InstallMethod {
  if (window.meetlogInstallEvent) return "prompt";
  const { userAgent, maxTouchPoints } = navigator;
  // iPads introduce themselves as Macs, but Macs have no touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "ios";
  return /Android/.test(userAgent) ? "menu" : null;
}

export function useInstallApp() {
  const isStandalone = useMediaQuery("(display-mode: standalone)");
  const method = useSyncExternalStore(subscribe, detectMethod, () => null);
  const [justInstalled, setJustInstalled] = useState(false);

  /** Opens the browser's own dialog. Resolves to whether the person accepted. */
  const promptInstall = useCallback(async () => {
    const event = window.meetlogInstallEvent;
    if (!event) return false;
    window.meetlogInstallEvent = null; // Each event can be used once
    await event.prompt();
    const accepted = (await event.userChoice).outcome === "accepted";
    setJustInstalled(accepted);
    window.dispatchEvent(new Event(INSTALL_EVENT_READY));
    return accepted;
  }, []);

  return { method: isStandalone || justInstalled ? null : method, promptInstall };
}
