"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface UpdatePromptProps {
  isReady: boolean;
  onUpdate: () => void;
}

/** Offers a new version without reloading by itself, so a recording is never interrupted. */
export function UpdatePrompt({ isReady, onUpdate }: UpdatePromptProps) {
  const [isDismissed, setIsDismissed] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-60 flex justify-center px-4 pt-safe sm:justify-end">
      <AnimatePresence>
        {isReady && !isDismissed && (
          <motion.div
            initial={{ y: -80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="pointer-events-auto mt-3 flex w-full max-w-sm items-center gap-3 rounded-2xl border border-border bg-card/95 p-3 shadow-2xl backdrop-blur-md"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">New version ready</p>
              <p className="text-xs text-muted-foreground">Finish any recording or upload first.</p>
            </div>
            <Button
              size="sm"
              disabled={isUpdating}
              onClick={() => {
                setIsUpdating(true);
                onUpdate();
              }}
              className="h-9 rounded-lg px-3"
            >
              {isUpdating ? "Updating..." : "Refresh"}
            </Button>
            <button
              type="button"
              aria-label="Later"
              onClick={() => setIsDismissed(true)}
              className="-ml-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
