import { prisma } from "@/lib/prisma";
import { deleteRecording } from "@/lib/recording-files";

const MEETINGS_AT_ONCE = 10;

export const RECORDINGS_LEFT_ERROR = "Some recordings could not be deleted, so not everything is gone yet. Please try again in a few minutes.";

/**
 * Deletes a workspace with its recordings, which are files that the database cannot delete
 * along. Each meeting goes together with its recording, so when the storage cannot be reached, trying again continues where it stopped. Returns false in that case.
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
