"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Wifi, WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { cn } from "@/lib/utils";

const BACK_ONLINE_MS = 2500;

/** Says when the connection drops, and briefly when it returns. */
export function ConnectionBanner() {
  const isOnline = useOnlineStatus();
  const wasOffline = useRef(false);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setShowBackOnline(true);
    const timer = setTimeout(() => setShowBackOnline(false), BACK_ONLINE_MS);
    return () => clearTimeout(timer);
  }, [isOnline]);

  const isVisible = !isOnline || showBackOnline;

  return (
    // Not needed on the offline page, which can appear at any address
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-60 flex justify-center px-4 pt-safe in-[body:has([data-offline-page])]:hidden"
    >
      <AnimatePresence>
        {isVisible && (
          <motion.div
            initial={{ y: -48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -48, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className={cn(
              "mt-2 flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg transition-colors duration-300",
              isOnline ? "bg-emerald-600 text-white" : "bg-foreground text-background",
            )}
          >
            {isOnline ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}
            {isOnline ? "Back online" : "You're offline. Changes can't be saved."}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
