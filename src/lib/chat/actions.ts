"use server";

import { authorizeWorkspace, type AccessDenied } from "@/lib/access";
import { clearConversation, loadConversation } from "@/lib/chat/conversation";
import type { ChatMessage } from "@/lib/chat/types";

/** The signed-in person's own conversation, about all meetings or about a single one. */
export async function loadChatAction(
  workspaceSlug: string,
  meetingId: string | null
): Promise<{ success: true; messages: ChatMessage[] } | AccessDenied> {
  const access = await authorizeWorkspace(workspaceSlug, "VIEWER");
  if (!access.success) return access;

  return { success: true, messages: await loadConversation(getOwner(access, meetingId)) };
}

export async function clearChatAction(
  workspaceSlug: string,
  meetingId: string | null
): Promise<{ success: true } | AccessDenied> {
  const access = await authorizeWorkspace(workspaceSlug, "VIEWER");
  if (!access.success) return access;

  await clearConversation(getOwner(access, meetingId));
  return { success: true };
}

// A meeting of another workspace finds nothing, because every message also has its workspace.
const getOwner = ({ workspaceId, user }: { workspaceId: string; user: { id: string } }, meetingId: string | null) => ({
  workspaceId,
  userId: user.id,
  meetingId: meetingId === null ? null : String(meetingId),
});
