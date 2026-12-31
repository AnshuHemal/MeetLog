"use server";

import { authorizeWorkspace, type AccessDenied } from "@/lib/access";
import { clearConversation, loadConversation } from "@/lib/workspace-chat/conversation";
import type { ChatMessage } from "@/lib/workspace-chat/types";

/** The signed-in person's own conversation. */
export async function loadChatAction(
  workspaceSlug: string
): Promise<{ success: true; messages: ChatMessage[] } | AccessDenied> {
  const access = await authorizeWorkspace(workspaceSlug, "VIEWER");
  if (!access.success) return access;

  return { success: true, messages: await loadConversation({ workspaceId: access.workspaceId, userId: access.user.id }) };
}

export async function clearChatAction(workspaceSlug: string): Promise<{ success: true } | AccessDenied> {
  const access = await authorizeWorkspace(workspaceSlug, "VIEWER");
  if (!access.success) return access;

  await clearConversation({ workspaceId: access.workspaceId, userId: access.user.id });
  return { success: true };
}
