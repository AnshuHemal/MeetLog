"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { MessageCircleQuestion } from "lucide-react";
import type { ChatMessage } from "@/lib/chat/types";
import { ChatPanel } from "./chat-panel";
import { useChat, type Chat } from "./use-chat";

const SUGGESTIONS = [
  "What was decided in this meeting?",
  "Who has to do what, and by when?",
  "Which questions were left open?",
  "Were any problems or risks mentioned?",
];

interface MeetingChatProviderProps {
  workspaceSlug: string;
  meetingId: string;
  initialMessages: ChatMessage[];
  children: React.ReactNode;
}

const MeetingChatContext = createContext<{ chat: Chat; workspaceSlug: string } | null>(null);

/**
 * Keeps the chat about one meeting outside of the viewer. An answer goes on while the Insights
 * panel of a phone is closed, and new words do not redraw the whole transcript.
 */
export function MeetingChatProvider({ workspaceSlug, meetingId, initialMessages, children }: MeetingChatProviderProps) {
  const chat = useChat({ workspaceSlug, meetingId }, initialMessages);
  const value = useMemo(() => ({ chat, workspaceSlug }), [chat, workspaceSlug]);
  return <MeetingChatContext.Provider value={value}>{children}</MeetingChatContext.Provider>;
}

/** The "Ask AI" tab of a meeting. */
export function MeetingChat({ onPlay }: { onPlay: (seconds: number) => void }) {
  const context = useContext(MeetingChatContext);
  if (!context) throw new Error("MeetingChat must be used within MeetingChatProvider");

  // The viewer passes a new function every second while it plays. The chat does not need to know.
  const latestOnPlay = useRef(onPlay);
  useEffect(() => {
    latestOnPlay.current = onPlay;
  }, [onPlay]);
  const play = useCallback((seconds: number) => latestOnPlay.current(seconds), []);

  return <ChatPanel chat={context.chat} workspaceSlug={context.workspaceSlug} onPlay={play} placeholder="Ask about this meeting" renderWelcome={renderWelcome} />;
}

const renderWelcome = (onAsk: (question: string) => void) => (
  <div className="m-auto w-full py-2">
    <div className="text-center">
      <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
        <MessageCircleQuestion className="size-5" />
      </span>
      <h3 className="text-base font-bold text-foreground">Ask about this meeting</h3>
      <p className="mx-auto mt-1 max-w-72 text-sm leading-6 text-muted-foreground text-pretty">Tap a source in the answer to hear that moment.</p>
    </div>
    <ul className="mt-5 space-y-2">
      {SUGGESTIONS.map((suggestion) => (
        <li key={suggestion}>
          <button
            type="button"
            onClick={() => onAsk(suggestion)}
            className="min-h-11 w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 active:bg-primary/10"
          >
            {suggestion}
          </button>
        </li>
      ))}
    </ul>
  </div>
);
