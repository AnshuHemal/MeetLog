"use client";

import { memo } from "react";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import { CITATION_MARKER, type Citation } from "@/lib/workspace-chat/types";
import { getSourceHref } from "./chat-sources";

const SOURCE_LINK = "#source-";

interface ChatAnswerProps {
  text: string;
  citations: Citation[];
  workspaceSlug: string;
}

/** The text of an answer, with small numbers that lead to the place in the meeting. */
export const ChatAnswer = memo(function ChatAnswer({ text, citations, workspaceSlug }: ChatAnswerProps) {
  const components: Components = {
    a: ({ href, children }) => {
      if (!href?.startsWith(SOURCE_LINK)) return <>{children}</>; // Links said or typed by others are not made clickable
      const number = Number(href.slice(SOURCE_LINK.length));
      const citation = citations[number - 1];
      const sourceHref = citation && getSourceHref(workspaceSlug, citation);
      if (!sourceHref) return null;

      return (
        <Link
          href={sourceHref}
          aria-label={`Source ${number}: ${[citation.meetingTitle, citation.timestampFormatted].filter(Boolean).join(", ")}`}
          title={[citation.meetingTitle, citation.timestampFormatted].filter(Boolean).join(" · ")}
          className="mx-0.5 inline-flex h-4.5 min-w-4.5 -translate-y-px items-center justify-center rounded-full bg-primary/10 px-1 align-middle text-[10px] font-bold tabular-nums text-primary no-underline transition-colors hover:bg-primary hover:text-primary-foreground"
        >
          {number}
        </Link>
      );
    },
  };

  return (
    <div className="space-y-3 text-[15px] leading-7 text-foreground wrap-anywhere [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-sm [&_h1]:text-base [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-bold [&_h3]:pt-1 [&_h3]:text-[15px] [&_h3]:font-bold [&_hr]:border-border [&_li]:pl-1 [&_li>p]:inline [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ul_ul]:mt-1.5">
      <ReactMarkdown components={components} disallowedElements={["img"]}>
        {text.replace(CITATION_MARKER, (_, number: string) => `[${number}](${SOURCE_LINK}${number})`)}
      </ReactMarkdown>
    </div>
  );
});
