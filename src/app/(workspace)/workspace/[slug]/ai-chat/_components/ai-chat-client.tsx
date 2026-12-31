"use client";

import { useCallback } from "react";
import { ChatPanel } from "@/components/chat/chat-panel";
import { useChat } from "@/components/chat/use-chat";
import type { ChatMessage } from "@/lib/chat/types";
import { ChatWelcome } from "./chat-welcome";

interface AIChatClientProps {
  workspaceSlug: string;
  initialMessages: ChatMessage[];
  meetingCount: number;
  latestMeetingTitle: string | null;
}

/** The chat about all meetings of the workspace. */
export function AIChatClient({ workspaceSlug, initialMessages, meetingCount, latestMeetingTitle }: AIChatClientProps) {
  const chat = useChat({ workspaceSlug, meetingId: null }, initialMessages);
  const renderWelcome = useCallback(
    (onAsk: (question: string) => void) => (
      <ChatWelcome workspaceSlug={workspaceSlug} meetingCount={meetingCount} latestMeetingTitle={latestMeetingTitle} onAsk={onAsk} />
    ),
    [workspaceSlug, meetingCount, latestMeetingTitle],
  );

  return (
    <ChatPanel
      chat={chat}
      workspaceSlug={workspaceSlug}
      placeholder="Ask about your meetings"
      renderWelcome={renderWelcome}
      canAsk={meetingCount > 0}
    />
  );
}
