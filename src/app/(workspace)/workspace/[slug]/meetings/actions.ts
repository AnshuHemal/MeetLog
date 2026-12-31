"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { authorizeMeeting, type AccessDenied } from "@/lib/access";
import { deleteGoogleDriveFile } from "@/lib/gdrive";
import { cleanMeetingTitle } from "@/lib/meeting-title";
import type { WorkspaceRole } from "@/generated/prisma/enums";

const DELETE_ALLOWED_ROLES: WorkspaceRole[] = ["OWNER", "ADMIN", "MEMBER"];

export interface DeleteMeetingResult {
  success: boolean;
  error?: string;
  title?: string;
}

export async function renameMeetingAction(
  meetingId: string,
  title: string,
): Promise<{ success: true; title: string } | AccessDenied> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;

  const newTitle = cleanMeetingTitle(title);
  if (!newTitle) return { success: false, error: "Please enter a title." };

  const { workspace } = await prisma.meeting.update({
    where: { id: String(meetingId) },
    data: { title: newTitle },
    select: { workspace: { select: { slug: true } } },
  });

  revalidatePath(`/workspace/${workspace.slug}`, "layout"); // The title is on nearly every page
  return { success: true, title: newTitle };
}

export async function deleteMeetingAction(
  meetingId: string,
  workspaceSlug: string,
): Promise<DeleteMeetingResult> {
  try {
    const user = await requireUser();

    const membership = await prisma.workspaceMember.findFirst({
      where: { userId: user.id, workspace: { slug: workspaceSlug } },
      select: { workspaceId: true, role: true },
    });

    if (!membership) {
      return { success: false, error: "You do not have access to this workspace." };
    }

    if (!DELETE_ALLOWED_ROLES.includes(membership.role)) {
      return { success: false, error: "You do not have permission to delete meetings." };
    }

    const meeting = await prisma.meeting.findFirst({
      where: { id: meetingId, workspaceId: membership.workspaceId },
      select: { id: true, title: true, audioUrl: true },
    });

    if (!meeting) {
      return { success: false, error: "Meeting not found." };
    }

    try {
      if (meeting.audioUrl) {
        await deleteGoogleDriveFile(meeting.audioUrl);
      }
    } catch (storageError) {
      console.warn(
        `[deleteMeeting] Google Drive delete warning for meeting ${meetingId}:`,
        storageError,
      );
    }

    await prisma.meeting.delete({ where: { id: meeting.id } });

    revalidatePath(`/workspace/${workspaceSlug}`);
    revalidatePath(`/workspace/${workspaceSlug}/meetings`);

    return { success: true, title: meeting.title };
  } catch (error: unknown) {
    console.error("[deleteMeeting] Unexpected error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete meeting.",
    };
  }
}
