"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, RotateCcw, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTypewriter } from "@/hooks/use-typewriter";
import { CITATION_MARKER, type ChatMessage } from "@/lib/workspace-chat/types";
import { ChatAnswer } from "./chat-answer";
import { ChatSources } from "./chat-sources";
import type { FailedQuestion, PendingAnswer } from "./use-chat";

export function Question({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-primary px-4 py-2.5 text-[15px] leading-6 text-primary-foreground wrap-anywhere">
        {text}
      </p>
    </div>
  );
}

function AnswerRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden className="mt-0.5 hidden size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:flex">
        <Sparkles className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-3">{children}</div>
    </div>
  );
}

export function Answer({ message, workspaceSlug }: { message: ChatMessage; workspaceSlug: string }) {
  return (
    <AnswerRow>
      <ChatAnswer text={message.text} citations={message.citations} workspaceSlug={workspaceSlug} />
      <ChatSources citations={message.citations} workspaceSlug={workspaceSlug} />
      <CopyButton message={message} />
    </AnswerRow>
  );
}

function CopyButton({ message: { text, citations } }: { message: ChatMessage }) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    const readable = text.replace(CITATION_MARKER, (_, number: string) => {
      const citation = citations[Number(number) - 1];
      return citation ? ` (${[citation.meetingTitle, citation.timestampFormatted].filter(Boolean).join(", ")})` : "";
    });
    try {
      await navigator.clipboard.writeText(readable);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      toast.error("Your browser did not allow copying.");
    }
  }

  return (
    <Button variant="ghost" size="sm" onClick={copy} className="-ml-2.5 text-xs text-muted-foreground">
      {isCopied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
      {isCopied ? "Copied" : "Copy"}
    </Button>
  );
}

/** The answer while it is written, or what the AI is doing until the first words arrive. */
export function AnswerInProgress({ pending, workspaceSlug }: { pending: PendingAnswer; workspaceSlug: string }) {
  const text = useTypewriter(pending.text);

  return (
    <AnswerRow>
      {pending.text ? (
        <ChatAnswer text={withoutHalfMarker(text)} citations={pending.citations} workspaceSlug={workspaceSlug} />
      ) : (
        <div role="status" className="flex h-7 items-center gap-2.5 text-sm text-muted-foreground">
          <span aria-hidden className="flex gap-1">
            {[0, 1, 2].map((dot) => (
              <motion.span
                key={dot}
                animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
                transition={{ duration: 1.1, repeat: Infinity, delay: dot * 0.16 }}
                className="size-1.5 rounded-full bg-primary"
              />
            ))}
          </span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={pending.status}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="min-w-0 truncate"
            >
              {pending.status}
            </motion.span>
          </AnimatePresence>
        </div>
      )}
    </AnswerRow>
  );
}

const withoutHalfMarker = (text: string) => text.replace(/\[{1,2}\d*\]?$/, "");

export function AnswerFailed({ failed, onRetry }: { failed: FailedQuestion; onRetry: () => void }) {
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3"
    >
      <TriangleAlert className="size-4.5 shrink-0 text-destructive" />
      <p className="min-w-40 flex-1 text-sm text-foreground">{failed.error}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RotateCcw /> Try again
      </Button>
    </motion.div>
  );
}
