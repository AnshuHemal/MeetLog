import { prisma } from "@/lib/prisma";
import { isDefaultSpeakerName } from "@/lib/speaker-id";

/** The longest period on the screen is 12 months, compared with the 12 months before. */
const MONTHS_LOADED = 25;

export interface SpeakerFact {
  name: string;
  /** False for "Speaker 1": that is somebody else in every meeting. */
  isNamed: boolean;
  seconds: number;
}

export interface MeetingFact {
  id: string;
  title: string;
  /** When it was uploaded; the date of the conversation itself is not known. */
  at: string;
  seconds: number;
  speakers: SpeakerFact[];
}

export interface TaskFact {
  at: string;
  isDone: boolean;
  /** Null when nobody has the task, or only an unnamed speaker. */
  assignee: string | null;
}

export interface AnalyticsFacts {
  meetings: MeetingFact[];
  tasks: TaskFact[];
}

/**
 * Everything the Analytics screen is calculated from. The calculation itself runs in the browser
 * (summary.ts), because only the browser knows where the reader's days and weeks begin.
 */
export async function loadAnalyticsFacts(workspaceId: string): Promise<AnalyticsFacts> {
  const since = new Date();
  since.setMonth(since.getMonth() - MONTHS_LOADED);

  const [meetings, speakingTimes, tasks] = await Promise.all([
    prisma.meeting.findMany({
      where: { workspaceId, status: "COMPLETED", createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        createdAt: true,
        durationSeconds: true,
        speakerLabels: { select: { speakerId: true, displayName: true } },
      },
    }),
    prisma.$queryRaw<{ meetingId: string; speakerId: string; seconds: number; lastEnd: number }[]>`
      SELECT s."meetingId", s."speakerId",
             SUM(GREATEST(s."endTime" - s."startTime", 0)) AS seconds, MAX(s."endTime") AS "lastEnd"
      FROM transcript_segments s JOIN meetings m ON m.id = s."meetingId"
      WHERE m."workspaceId" = ${workspaceId} AND m.status = 'COMPLETED' AND m."createdAt" >= ${since}
      GROUP BY s."meetingId", s."speakerId"`,
    prisma.actionItem.findMany({
      where: { meeting: { workspaceId }, createdAt: { gte: since } },
      select: { createdAt: true, status: true, assigneeName: true },
    }),
  ]);

  const timesByMeeting = new Map<string, typeof speakingTimes>();
  for (const time of speakingTimes) {
    timesByMeeting.set(time.meetingId, [...(timesByMeeting.get(time.meetingId) ?? []), time]);
  }

  return {
    meetings: meetings.map(({ id, title, createdAt, durationSeconds, speakerLabels }) => {
      const times = timesByMeeting.get(id) ?? [];
      const names = new Map(speakerLabels.map(({ speakerId, displayName }) => [speakerId, displayName.trim()]));
      return {
        id,
        title,
        at: createdAt.toISOString(),
        seconds: durationSeconds || Math.max(0, ...times.map(({ lastEnd }) => lastEnd)),
        // Labels are per meeting: the same speaker ID belongs to another person elsewhere.
        speakers: times.map(({ speakerId, seconds }) => {
          const name = names.get(speakerId) || `Speaker ${speakerId.replace(/^SPEAKER_0*(?=\d)/, "")}`;
          return { name, isNamed: !isDefaultSpeakerName(name), seconds };
        }),
      };
    }),
    tasks: tasks.map(({ createdAt, status, assigneeName }) => ({
      at: createdAt.toISOString(),
      isDone: status === "COMPLETED",
      assignee: assigneeName?.trim() && !isDefaultSpeakerName(assigneeName) ? assigneeName.trim() : null,
    })),
  };
}
