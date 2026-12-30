"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { PWA_COLORS } from "@/config/pwa";

/** Matches the phone's status bar to the theme chosen in MeetLog, not only to the phone's own. */
export function ThemeColorSync() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname(); // Next.js may write the tags again when the page changes

  useEffect(() => {
    if (!resolvedTheme) return;
    const color = resolvedTheme === "dark" ? PWA_COLORS.dark : PWA_COLORS.light;
    document.querySelectorAll('meta[name="theme-color"]').forEach((tag) => tag.setAttribute("content", color));
  }, [resolvedTheme, pathname]);

  return null;
}
