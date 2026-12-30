"use client";

import { useEffect } from "react";
import { usePwa } from "@/components/pwa/pwa-provider";
import { INSTALL_SUGGESTED_KEY, INSTALL_PROMPT_DELAY_MS, INSTALL_SNOOZE_MS } from "@/config/pwa";
import { useMediaQuery } from "@/hooks/use-media-query";

function wasSuggestedRecently(): boolean {
  const lastShown = Number(localStorage.getItem(INSTALL_SUGGESTED_KEY));
  return Date.now() - lastShown < INSTALL_SNOOZE_MS;
}

/** Suggests installing on phones and tablets, on the home screen only and at most every two weeks. */
export function InstallSuggestion() {
  const { canInstall, openInstallSheet } = usePwa();
  const isTouchDevice = useMediaQuery("(pointer: coarse)");

  useEffect(() => {
    if (!canInstall || !isTouchDevice || wasSuggestedRecently()) return;
    const timer = setTimeout(() => {
      localStorage.setItem(INSTALL_SUGGESTED_KEY, String(Date.now()));
      openInstallSheet();
    }, INSTALL_PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [canInstall, isTouchDevice, openInstallSheet]);

  return null;
}
