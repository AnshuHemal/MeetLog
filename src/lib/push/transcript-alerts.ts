import { prisma } from "@/lib/prisma";
import { sendPushToUsers } from "@/lib/push/send";

/**
 * Tells people when the transcript they are waiting for is ready, or could not be made.
 * Nothing here may stop a transcription, so problems are logged and never thrown.
 */

const MAX_TITLE_LENGTH = 80;

async function quietly<T>(task: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await task();
  } catch (error) {
    console.error("[TRANSCRIPT ALERTS]", error instanceof Error ? error.message : error);
    return fallback;
  }
}

/** Remembers that this person wants to know when the current transcription ends. */
export function watchTranscript(meetingId: string, userId: string): Promise<void> {
  return quietly(async () => {
    await prisma.transcriptAlert.upsert({
      where: { meetingId_userId: { meetingId, userId } },
      create: { meetingId, userId },
      update: {},
    });
  }, undefined);
}

export function isWatchingTranscript(meetingId: string, userId: string): Promise<boolean> {
  return quietly(async () => (await prisma.transcriptAlert.count({ where: { meetingId, userId } })) > 0, false);
}

export function notifyTranscriptReady(meetingId: string): Promise<void> {
  return tellWatchers(meetingId, (title) => ({ title: "Transcript ready", body: title }));
}

export function notifyTranscriptFailed(meetingId: string): Promise<void> {
  return tellWatchers(meetingId, (title) => ({ title: "Transcript failed", body: `${title}. Tap to try again.` }));
}

function tellWatchers(meetingId: string, describe: (meetingTitle: string) => { title: string; body: string }): Promise<void> {
  return quietly(async () => {
    const meeting = await prisma.meeting.findUnique({
      where: { id: meetingId },
      select: { title: true, workspaceId: true, workspace: { select: { slug: true } } },
    });
    if (!meeting) return;

    // Someone who left the workspace meanwhile may no longer see its meetings.
    const watchers = await prisma.transcriptAlert.findMany({
      where: { meetingId, user: { workspaceMembers: { some: { workspaceId: meeting.workspaceId } } } },
      select: { userId: true },
    });
    await prisma.transcriptAlert.deleteMany({ where: { meetingId } });

    const { title } = meeting;
    const shortTitle = title.length > MAX_TITLE_LENGTH ? `${title.slice(0, MAX_TITLE_LENGTH - 1)}…` : title;
    await sendPushToUsers(
      watchers.map((watcher) => watcher.userId),
      {
        ...describe(shortTitle),
        url: `/workspace/${meeting.workspace.slug}/meetings/${meetingId}`,
        tag: `meeting-${meetingId}`,
      },
    );
  }, undefined);
}
