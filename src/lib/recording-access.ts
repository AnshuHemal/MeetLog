import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/session";
import { getGoogleDriveFileId } from "@/lib/gdrive";
import type { AccessDenied } from "@/lib/access";

/**
 * All recordings sit in one Google Drive account that the server can read in full, so a file
 * ID on its own proves nothing. Access always goes through the meeting that uses the file.
 */

async function findMeetingsUsingFile(fileId: string) {
  const candidates = await prisma.meeting.findMany({
    where: { audioUrl: { contains: fileId } },
    select: { workspaceId: true, audioUrl: true, isPublic: true, shareToken: true },
  });
  return candidates.filter((meeting) => getGoogleDriveFileId(meeting.audioUrl) === fileId);
}

/** True for members of a workspace that uses the recording, and for holders of its share link. */
export async function canPlayRecording(fileId: string, shareToken: string | null): Promise<boolean> {
  const meetings = await findMeetingsUsingFile(fileId);
  if (shareToken && meetings.some((m) => m.isPublic && m.shareToken === shareToken)) return true;

  const user = await getUser();
  if (!user || meetings.length === 0) return false;
  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspaceId: { in: meetings.map((m) => m.workspaceId) } },
    select: { id: true },
  });
  return membership !== null;
}

/**
 * Checks a recording before it is attached to a meeting. Without this, someone could attach
 * another workspace's file to their own meeting, then play it or delete it from there.
 */
export async function checkNewRecording(
  audioUrl: string,
  workspaceId: string
): Promise<AccessDenied | null> {
  if (!audioUrl.startsWith("https://drive.google.com/")) {
    return { success: false, error: "The recording has to be uploaded before it can be used." };
  }
  const meetings = await findMeetingsUsingFile(getGoogleDriveFileId(audioUrl));
  return meetings.some((m) => m.workspaceId !== workspaceId)
    ? { success: false, error: "You do not have access to this recording." }
    : null;
}
