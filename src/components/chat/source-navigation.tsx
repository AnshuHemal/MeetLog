"use client";

import { createContext, useContext } from "react";
import Link from "next/link";
import type { Citation } from "@/lib/chat/types";

export interface SourceNavigation {
  workspaceSlug: string;
  /** Set where the recording is already open: a source then plays it instead of leaving the page. */
  onPlay?: (seconds: number) => void;
}

const SourceNavigationContext = createContext<SourceNavigation | null>(null);

export const SourceNavigationProvider = SourceNavigationContext.Provider;

export function useSourceNavigation(): SourceNavigation {
  const navigation = useContext(SourceNavigationContext);
  if (!navigation) throw new Error("useSourceNavigation must be used within SourceNavigationProvider");
  return navigation;
}

interface SourceLinkProps extends React.AriaAttributes {
  citation: Citation;
  title?: string;
  className: string;
  children: React.ReactNode;
}

/** Leads to the moment a source is about. Plain content when its meeting was deleted. */
export function SourceLink({ citation: { meetingId, timestampSeconds }, children, ...props }: SourceLinkProps) {
  const { workspaceSlug, onPlay } = useSourceNavigation();

  if (!meetingId) return <span {...props}>{children}</span>;
  if (onPlay && timestampSeconds !== null) {
    return (
      <button type="button" onClick={() => onPlay(timestampSeconds)} {...props}>
        {children}
      </button>
    );
  }
  const meeting = `/workspace/${workspaceSlug}/meetings/${meetingId}`;
  return (
    <Link href={timestampSeconds === null ? meeting : `${meeting}?t=${timestampSeconds}`} {...props}>
      {children}
    </Link>
  );
}
