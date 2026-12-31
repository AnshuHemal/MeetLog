"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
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
import { ChatComposer } from "./chat-composer";
import { Answer, AnswerFailed, AnswerInProgress, Question } from "./chat-message";
import { SourceNavigationProvider } from "./source-navigation";
import type { Chat } from "./use-chat";

interface ChatPanelProps {
  chat: Chat;
  workspaceSlug: string;
  /** Plays the open recording from a moment. Without it, sources lead to the page of their meeting. */
  onPlay?: (seconds: number) => void;
  placeholder: string;
  /** Shown while the chat is empty. */
  renderWelcome: (onAsk: (question: string) => void) => React.ReactNode;
  /** False when there is nothing to ask about yet. */
  canAsk?: boolean;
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

/** A whole conversation with the question box below it. Fills the space it is given. */
export const ChatPanel = memo(function ChatPanel({ chat, workspaceSlug, onPlay, placeholder, renderWelcome, canAsk = true }: ChatPanelProps) {
  const { messages, pending, failed, ask, clear } = chat;
  const sources = useMemo(() => ({ workspaceSlug, onPlay }), [workspaceSlug, onPlay]);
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
    <SourceNavigationProvider value={sources}>
      <div className="@container/chat flex min-h-0 flex-1 flex-col">
        <div onMouseDown={keepKeyboardOpen} className="relative min-h-0 flex-1">
          <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
            <div ref={contentRef} className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6 px-4 py-5 @xl/chat:px-6">
              {isEmpty && renderWelcome(handleAsk)}

              {messages.length > 0 && <ClearButton onClear={handleClear} isDisabled={pending !== null} />}

              {messages.map((message, index) => (
                <div key={message.id} className="space-y-6">
                  <DayDivider date={message.createdAt} previousDate={messages[index - 1]?.createdAt} />
                  {message.sender === "user" ? (
                    <Question text={message.text} />
                  ) : (
                    <Answer message={message} />
                  )}
                </div>
              ))}

              {pending && (
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-6">
                  <Question text={pending.question} />
                  <AnswerInProgress pending={pending} />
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

        {canAsk && (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-3 pt-1 @xl/chat:px-6">
            <ChatComposer placeholder={placeholder} isBusy={pending !== null} onAsk={handleAsk} />
            <p className="mt-2 text-center text-xs text-muted-foreground">Other members can&apos;t see this chat. AI can be wrong, so check the sources.</p>
          </div>
        )}
        <p role="status" className="sr-only">{!pending && messages.at(-1)?.sender === "ai" ? "Answer complete" : ""}</p>
      </div>
    </SourceNavigationProvider>
  );
});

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
