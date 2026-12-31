"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/shared/local-time";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ChatMessage } from "@/lib/workspace-chat/types";
import { ChatComposer } from "./chat-composer";
import { Answer, AnswerFailed, AnswerInProgress, Question } from "./chat-message";
import { ChatWelcome } from "./chat-welcome";
import { useChat } from "./use-chat";

interface AIChatClientProps {
  workspaceSlug: string;
  initialMessages: ChatMessage[];
  meetingCount: number;
  latestMeetingTitle: string | null;
}

function getDayLabel(isoDate: string): string {
  const date = new Date(isoDate);
  const startOfDay = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const daysAgo = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Tapping a button would take the focus from the question box. The keyboard would close, the tab
 * bar come back, and the button move away from under the finger.
 */
function keepKeyboardOpen(event: React.MouseEvent) {
  if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
}

export function AIChatClient({ workspaceSlug, initialMessages, meetingCount, latestMeetingTitle }: AIChatClientProps) {
  const { messages, pending, failed, ask, clear } = useChat(workspaceSlug, initialMessages);
  const { scrollRef, contentRef, isAtEnd, scrollToEnd } = useStickToEnd();
  const isEmpty = messages.length === 0 && !pending && !failed;

  function handleAsk(question: string) {
    scrollToEnd();
    void ask(question);
  }

  async function handleClear() {
    const error = await clear();
    if (error) toast.error(error);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div onMouseDown={keepKeyboardOpen} className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
          <div ref={contentRef} className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6 px-4 py-5 sm:px-6">
            {isEmpty && (
              <ChatWelcome
                workspaceSlug={workspaceSlug}
                meetingCount={meetingCount}
                latestMeetingTitle={latestMeetingTitle}
                onAsk={handleAsk}
              />
            )}

            {messages.length > 0 && <ClearButton onClear={handleClear} isDisabled={pending !== null} />}

            {messages.map((message, index) => (
              <div key={message.id} className="space-y-6">
                <DayDivider date={message.createdAt} previousDate={messages[index - 1]?.createdAt} />
                {message.sender === "user" ? (
                  <Question text={message.text} />
                ) : (
                  <Answer message={message} workspaceSlug={workspaceSlug} />
                )}
              </div>
            ))}

            {pending && (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-6">
                <Question text={pending.question} />
                <AnswerInProgress pending={pending} workspaceSlug={workspaceSlug} />
              </motion.div>
            )}
            {failed && (
              <div className="space-y-4">
                <Question text={failed.question} />
                <AnswerFailed failed={failed} onRetry={() => handleAsk(failed.question)} />
              </div>
            )}
          </div>
        </div>

        <AnimatePresence>
          {!isAtEnd && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.15 }}
              className="absolute inset-x-0 bottom-3 flex justify-center"
            >
              <Button variant="outline" size="icon" aria-label="Go to the latest message" onClick={() => scrollToEnd("smooth")} className="rounded-full bg-card shadow-md dark:bg-card">
                <ArrowDown className="size-4" />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {meetingCount > 0 && (
        <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-3 pt-1 sm:px-6">
          <ChatComposer isBusy={pending !== null} onAsk={handleAsk} />
          <p className="mt-2 text-center text-xs text-muted-foreground">Other members can&apos;t see this chat. AI can be wrong, so check the sources.</p>
        </div>
      )}
      <p role="status" className="sr-only">{!pending && messages.at(-1)?.sender === "ai" ? "Answer complete" : ""}</p>
    </div>
  );
}

/** Days are different around the world, so this waits for the browser's own clock. */
function DayDivider({ date, previousDate }: { date: string; previousDate?: string }) {
  if (previousDate && date.slice(0, 10) === previousDate.slice(0, 10)) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      <LocalTime>{getDayLabel(date)}</LocalTime>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function ClearButton({ onClear, isDisabled }: { onClear: () => void; isDisabled: boolean }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" disabled={isDisabled} className="-mb-3 self-end text-xs text-muted-foreground">
          <Trash2 /> Clear chat
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear this chat?</AlertDialogTitle>
          <AlertDialogDescription>
            Your questions and the answers are deleted for good. Your meetings are not changed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onClear}>Clear chat</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Keeps the newest text in view while it grows, unless the reader has scrolled up. */
function useStickToEnd() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const isSticking = useRef(true);
  const [isAtEnd, setIsAtEnd] = useState(true);

  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;

    let lastTop = scroller.scrollTop;
    const handleScroll = () => {
      const isNearEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
      // Text that arrives also moves the end away. Only scrolling up means that someone wants to stay.
      if (isNearEnd) isSticking.current = true;
      else if (scroller.scrollTop < lastTop) isSticking.current = false;
      lastTop = scroller.scrollTop;
      setIsAtEnd(isSticking.current);
    };
    const observer = new ResizeObserver(() => {
      if (isSticking.current) scroller.scrollTop = scroller.scrollHeight;
      else handleScroll();
    });
    observer.observe(content);
    observer.observe(scroller); // The keyboard of a phone makes it smaller
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", handleScroll);
    };
  }, []);

  function scrollToEnd(behavior: ScrollBehavior = "instant") {
    isSticking.current = true;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior });
  }

  return { scrollRef, contentRef, isAtEnd, scrollToEnd };
}
