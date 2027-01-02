"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Sparkles, UploadCloud } from "lucide-react";
import { FadeIn, StaggerChildren, fadeUpVariants } from "@/components/motion/fade-in";
import { EditorsOnly } from "@/components/shared/editors-only";
import { Button } from "@/components/ui/button";

interface ChatWelcomeProps {
  workspaceSlug: string;
  meetingCount: number;
  latestMeetingTitle: string | null;
  onAsk: (question: string) => void;
}

/** What to do with an empty chat: ask one of these, or upload the first meeting. */
export function ChatWelcome({ workspaceSlug, meetingCount, latestMeetingTitle, onAsk }: ChatWelcomeProps) {
  const suggestions = [
    latestMeetingTitle && `What was decided in “${latestMeetingTitle}”?`,
    "Which tasks are still open, and who has them?",
    "What were the most important points of the last few meetings?",
    "Which questions were left without an answer?",
  ].filter((suggestion): suggestion is string => Boolean(suggestion));

  return (
    <div className="m-auto w-full py-6 text-center">
      <FadeIn direction="down" className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
        <Sparkles className="size-6" />
      </FadeIn>
      <FadeIn delay={0.05}>
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Ask about your meetings</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground text-pretty">
          {meetingCount > 0
            ? "You get an answer with its sources. Tap a source to hear that moment in the recording."
            : "Once your first meeting is transcribed, you can ask anything about it here."}
        </p>
      </FadeIn>

      {meetingCount > 0 ? (
        <StaggerChildren className="mt-6 grid gap-2.5 text-left sm:grid-cols-2 @5xl/chat:mt-8 @5xl/chat:grid-cols-4 @5xl/chat:gap-4">
          {suggestions.map((suggestion) => (
            <motion.button
              key={suggestion}
              type="button"
              variants={fadeUpVariants}
              whileTap={{ scale: 0.98 }}
              onClick={() => onAsk(suggestion)}
              className="group flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="line-clamp-2 flex-1">{suggestion}</span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
            </motion.button>
          ))}
        </StaggerChildren>
      ) : (
        <FadeIn delay={0.12} className="mt-6">
          <EditorsOnly>
            <Button asChild>
              <Link href={`/workspace/${workspaceSlug}/upload`}>
                <UploadCloud className="size-4" /> Upload a meeting
              </Link>
            </Button>
          </EditorsOnly>
        </FadeIn>
      )}
    </div>
  );
}
