import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/session";
import { getGoogleDriveFileId } from "@/lib/gdrive";
import { getStorageKey } from "@/lib/recording-url";
import { getYouTubeVideoId, toYouTubeUrl } from "@/lib/youtube";
import type { AccessDenied } from "@/lib/access";

/**
 * All recordings sit in one storage that the server can read in full, so the name of a file on
 * its own proves nothing. Access always goes through the meeting that uses the file.
 */

const NO_ACCESS: AccessDenied = { success: false, error: "You do not have access to this recording." };

interface MeetingAccess {
  workspaceId: string;
  isPublic: boolean;
  shareToken: string | null;
}
const MEETING_ACCESS = { workspaceId: true, isPublic: true, shareToken: true } as const;

async function findMeetingsUsingDriveFile(fileId: string) {
  const candidates = await prisma.meeting.findMany({
    where: { audioUrl: { contains: fileId } },
    select: { ...MEETING_ACCESS, audioUrl: true },
  });
  return candidates.filter((meeting) => getGoogleDriveFileId(meeting.audioUrl) === fileId);
}

/** True for members of a workspace that uses the recording, and for holders of its share link. */
async function canPlay(meetings: MeetingAccess[], shareToken: string | null): Promise<boolean> {
  if (shareToken && meetings.some((m) => m.isPublic && m.shareToken === shareToken)) return true;

  const user = await getUser();
  if (!user || meetings.length === 0) return false;
  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspaceId: { in: meetings.map((m) => m.workspaceId) } },
    select: { id: true },
  });
  return membership !== null;
}

export const canPlayRecording = async (audioUrl: string, shareToken: string | null) =>
  canPlay(await prisma.meeting.findMany({ where: { audioUrl }, select: MEETING_ACCESS }), shareToken);

export const canPlayDriveFile = async (fileId: string, shareToken: string | null) =>
  canPlay(await findMeetingsUsingDriveFile(fileId), shareToken);

/**
 * Checks a recording before it is attached to a meeting. Without this, someone could attach
 * another workspace's file to their own meeting, then play it or delete it from there.
 */
export function checkNewRecording(audioUrl: string, workspaceId: string): AccessDenied | null {
  const videoId = getYouTubeVideoId(audioUrl);
  if (videoId && audioUrl === toYouTubeUrl(videoId)) return null; // Open to everybody anyway

  const key = getStorageKey(audioUrl);
  if (!key) return { success: false, error: "The recording has to be uploaded before it can be used." };
  return /^[\w-]+\.\w+$/.test(key.slice(workspaceId.length + 1)) && key.startsWith(`${workspaceId}/`) ? null : NO_ACCESS;
}

/** Our server can open files in Google Drive that belong to meetings of others. */
export async function checkDriveLink(url: string, workspaceId: string): Promise<AccessDenied | null> {
  const meetings = await findMeetingsUsingDriveFile(getGoogleDriveFileId(url));
  return meetings.some((m) => m.workspaceId !== workspaceId) ? NO_ACCESS : null;
}
