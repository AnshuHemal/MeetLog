"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, FileAudio, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Citation } from "@/lib/workspace-chat/types";

const SHOWN_AT_FIRST = 3;

/** Null for meetings that were deleted after the answer was written. */
export function getSourceHref(workspaceSlug: string, { meetingId, timestampSeconds }: Citation): string | null {
  if (!meetingId) return null;
  const meeting = `/workspace/${workspaceSlug}/meetings/${meetingId}`;
  return timestampSeconds === null ? meeting : `${meeting}?t=${timestampSeconds}`;
}

/** Where an answer comes from. Each source opens the recording at that moment. */
export function ChatSources({ citations, workspaceSlug }: { citations: Citation[]; workspaceSlug: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  if (citations.length === 0) return null;

  const shown = isExpanded ? citations : citations.slice(0, SHOWN_AT_FIRST);
  const hiddenCount = citations.length - SHOWN_AT_FIRST;

  return (
    <section aria-label="Sources" className="overflow-hidden rounded-xl border border-border bg-card">
      <ol className="divide-y divide-border">
        <AnimatePresence initial={false}>
          {shown.map((citation, index) => (
            <motion.li
              key={index}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
              className="overflow-hidden"
            >
              <Source number={index + 1} citation={citation} href={getSourceHref(workspaceSlug, citation)} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      {hiddenCount > 0 && (
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className="flex min-h-10 w-full items-center justify-center gap-1.5 border-t border-border text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
        >
          {isExpanded ? "Show fewer sources" : `Show ${hiddenCount} more ${hiddenCount === 1 ? "source" : "sources"}`}
          <ChevronDown className={cn("size-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

function Source({ number, citation, href }: { number: number; citation: Citation; href: string | null }) {
  const content = (
    <>
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold tabular-nums text-primary">
        {number}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium text-foreground">{citation.meetingTitle}</span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{citation.timestampFormatted}</span>
        </span>
        <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">
          {href ? [citation.speakerName, citation.snippet].filter(Boolean).join(": ") || "Opens the whole meeting" : "This meeting was deleted"}
        </span>
      </span>
    </>
  );

  if (!href) return <div className="flex gap-3 px-3 py-2.5 opacity-60">{content}</div>;

  const Icon = citation.timestampSeconds === null ? FileAudio : Play;
  return (
    <Link href={href} className="group flex gap-3 px-3 py-2.5 transition-colors hover:bg-muted/50 active:bg-muted">
      {content}
      <Icon className="mt-1 size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
    </Link>
  );
}
