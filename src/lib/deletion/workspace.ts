import { isAxiosError } from "axios";
import { deleteGoogleDriveFile } from "@/lib/gdrive";
import { prisma } from "@/lib/prisma";

const MEETINGS_AT_ONCE = 10;

export const RECORDINGS_LEFT_ERROR = "Some recordings could not be deleted, so not everything is gone yet. Please try again in a few minutes.";

/**
 * Deletes a workspace with its recordings, which are files in Google Drive that the database
 * cannot delete along. Each meeting goes together with its recording, so when Drive cannot be
 * reached, trying again continues where it stopped. Returns false in that case.
 */
export async function deleteWorkspace(workspaceId: string): Promise<boolean> {
  for (;;) {
    const meetings = await prisma.meeting.findMany({
      where: { workspaceId },
      select: { id: true, audioUrl: true },
      take: MEETINGS_AT_ONCE,
    });
    if (meetings.length === 0) break;

    const results = await Promise.all(meetings.map(({ audioUrl }) => deleteRecording(audioUrl)));
    await prisma.meeting.deleteMany({ where: { id: { in: meetings.filter((_, index) => results[index]).map(({ id }) => id) } } });
    if (results.includes(false)) return false;
  }

  await prisma.workspace.deleteMany({ where: { id: workspaceId } });
  return true;
}

async function deleteRecording(audioUrl: string, isLastTry = false): Promise<boolean> {
  try {
    await deleteGoogleDriveFile(audioUrl); // Fine with files that are gone already
    return true;
  } catch (error) {
    const reason = isAxiosError(error) ? error.response?.data?.error?.errors?.[0]?.reason : null;
    if (reason === "insufficientFilePermissions") {
      // It belongs to another Google account. Waiting for it would keep the workspace forever.
      console.error(`[DELETION] Has to be deleted by hand in Google Drive: ${audioUrl}`);
      return true;
    }
    if (isLastTry) return false;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return deleteRecording(audioUrl, true);
  }
}
