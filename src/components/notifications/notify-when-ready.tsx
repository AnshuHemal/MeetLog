"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, Check, Loader2 } from "lucide-react";
import { useNotifications } from "@/components/notifications/notifications-provider";
import { Button } from "@/components/ui/button";
import { watchTranscriptAction } from "@/lib/push/actions";

interface NotifyWhenReadyProps {
  meetingId: string;
  /** Whether the server already knows that this person is waiting. True for whoever uploaded it. */
  isWatching: boolean;
}

/** Offered while a transcript is being made, when a notification is actually useful. */
export function NotifyWhenReady({ meetingId, isWatching }: NotifyWhenReadyProps) {
  const { status, isBusy, hasFailed, turnOn } = useNotifications();
  const [hasAsked, setHasAsked] = useState(isWatching);
  const [isSaving, setIsSaving] = useState(false);

  if (status === "hidden" || status === "blocked") return null;
  const isWaitingForPush = status === "on" && hasAsked;

  async function handleClick() {
    setIsSaving(true);
    const isOn = status === "on" || (await turnOn());
    if (isOn && !hasAsked) setHasAsked((await watchTranscriptAction(meetingId).catch(() => null))?.success ?? false);
    setIsSaving(false);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
      className="flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4"
    >
      <motion.span
        key={String(isWaitingForPush)}
        initial={{ rotate: 0 }}
        animate={{ rotate: isWaitingForPush ? [0, -14, 12, -8, 6, 0] : 0 }}
        transition={{ duration: 0.7 }}
        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
      >
        <BellRing className="size-5" />
      </motion.span>

      <div className="min-w-0 flex-1" aria-live="polite">
        <p className="text-sm font-semibold text-foreground">
          {isWaitingForPush ? "We'll let you know" : "Don't want to wait?"}
        </p>
        <p className="text-xs text-muted-foreground">
          {hasFailed
            ? "That didn't work. Please try again."
            : isWaitingForPush
              ? "You can close MeetLog and put your phone away."
              : status === "needs-install"
                ? "Install MeetLog to get a notification when it's ready."
                : "Get a notification when the transcript is ready."}
        </p>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {isWaitingForPush ? (
          <motion.span
            key="on"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 20 }}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"
          >
            <Check className="size-4" />
          </motion.span>
        ) : (
          <motion.span key="off" exit={{ opacity: 0, scale: 0.9 }}>
            <Button size="sm" onClick={handleClick} disabled={isBusy || isSaving} className="h-10 rounded-xl px-4 sm:h-9">
              {isBusy || isSaving ? <Loader2 className="size-4 animate-spin" /> : status === "needs-install" ? "Install" : "Notify me"}
            </Button>
          </motion.span>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
