import { prisma } from "@/lib/prisma";
import { formatSecondsToTime } from "@/lib/time-utils";

const MAX_MEETINGS = 1000;
/** Lines of one speaker are joined up to this length. It saves tokens and keeps sources precise. */
const BLOCK_SECONDS = 25;

export interface ChatTask {
  text: string;
  assignee: string | null;
  /** Such as "2027-01-05". */
  /** "2027-01-05", "Before the launch", or both. */
  due: string | null;
  isDone: boolean;
}

export interface ChatMeeting {
  id: string;
  /** How the AI refers to the meeting: M1 is the newest. */
  number: number;
  title: string;
  date: Date;
  durationSeconds: number;
  summary: string;
  tasks: ChatTask[];
  speakers: Map<string, string>;
  /** People who were there without speaking. */
  listeners: string[];
  /** Estimated size of the whole transcript. */
  tokens: number;
}

export interface TranscriptLine {
  meetingId: string;
  speakerId: string;
  startTime: number;
  text: string;
}

/** Measured with Gemini: 4.1 letters per token in English, 4.5 in Hindi, 5.3 in Tamil, 2.8 in Gujarati. */
const LETTERS_PER_TOKEN = 3.5;

/** A careful estimate, good enough to stay within a limit. */
export const estimateTokens = (text: string) => Math.ceil(text.length / LETTERS_PER_TOKEN);

export const includesWord = (text: string, word: string) => text.toLowerCase().includes(word.toLowerCase());

/** The finished meetings of a workspace, newest first, without their transcripts. Or only one of them. */
export async function loadMeetings(workspaceId: string, meetingId: string | null): Promise<ChatMeeting[]> {
  const [meetings, sizes] = await Promise.all([
    prisma.meeting.findMany({
      where: { workspaceId, status: "COMPLETED", ...(meetingId && { id: meetingId }) },
      orderBy: { createdAt: "desc" },
      take: MAX_MEETINGS,
      select: {
        id: true,
        title: true,
        createdAt: true,
        heldAt: true,
        otherAttendees: { select: { name: true }, orderBy: { position: "asc" } },
        durationSeconds: true,
        summaryMarkdown: true,
        speakerLabels: { select: { speakerId: true, displayName: true } },
        actionItems: { select: { taskDescription: true, assigneeName: true, dueDate: true, dueText: true, status: true }, orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.$queryRaw<{ id: string; lines: number; letters: number }[]>`
      SELECT s."meetingId" AS id, COUNT(*)::int AS lines, SUM(LENGTH(s.text))::int AS letters
      FROM transcript_segments s JOIN meetings m ON m.id = s."meetingId"
      WHERE m."workspaceId" = ${workspaceId} AND m.status = 'COMPLETED'
        AND (${meetingId}::text IS NULL OR m.id = ${meetingId})
      GROUP BY s."meetingId"`,
  ]);

  const tokensById = new Map(
    // Times and names add about 8 tokens to each block, and a block joins about two lines.
    sizes.map(({ id, lines, letters }) => [id, Math.ceil(letters / LETTERS_PER_TOKEN) + lines * 4]),
  );

  // By the day of the meeting. An old recording can be uploaded today.
  const dated = meetings.map((meeting) => ({ ...meeting, date: meeting.heldAt ?? meeting.createdAt })).sort((a, b) => b.date.getTime() - a.date.getTime());
  return dated.map((meeting, index) => ({
    id: meeting.id,
    number: index + 1,
    title: meeting.title,
    date: meeting.date,
    durationSeconds: meeting.durationSeconds,
    summary: meeting.summaryMarkdown ?? "",
    tasks: meeting.actionItems.map(({ taskDescription, assigneeName, dueDate, dueText, status }) => ({
      text: taskDescription,
      assignee: assigneeName,
      due: [dueDate?.toISOString().slice(0, 10), dueText].filter(Boolean).join(", ") || null,
      isDone: status === "COMPLETED",
    })),
    speakers: new Map(meeting.speakerLabels.map(({ speakerId, displayName }) => [speakerId, displayName])),
    listeners: meeting.otherAttendees.map(({ name }) => name),
    tokens: tokensById.get(meeting.id) ?? 0,
  }));
}

export async function loadTranscripts(meetingIds: string[]): Promise<Map<string, TranscriptLine[]>> {
  const lines = await prisma.transcriptSegment.findMany({
    where: { meetingId: { in: meetingIds } },
    orderBy: [{ meetingId: "asc" }, { index: "asc" }],
    select: { meetingId: true, speakerId: true, startTime: true, text: true },
  });
  const transcripts = new Map<string, TranscriptLine[]>(meetingIds.map((id) => [id, []]));
  for (const line of lines) transcripts.get(line.meetingId)?.push(line);
  return transcripts;
}

export function getSpeakerName(meeting: Pick<ChatMeeting, "speakers">, speakerId: string): string {
  return meeting.speakers.get(speakerId) ?? `Speaker ${speakerId.replace(/^SPEAKER_0*(?=\d)/, "")}`;
}

/** The transcript as text blocks of one speaker each: "[12:34] Asha: ...". */
export function toBlocks(meeting: Pick<ChatMeeting, "speakers">, lines: Omit<TranscriptLine, "meetingId">[]): string[] {
  const blocks: { start: number; speakerId: string; text: string }[] = [];
  for (const { startTime, speakerId, text } of lines) {
    const last = blocks.at(-1);
    if (last?.speakerId === speakerId && startTime - last.start < BLOCK_SECONDS) last.text += ` ${text.trim()}`;
    else blocks.push({ start: startTime, speakerId, text: text.trim() });
  }
  return blocks.map(({ start, speakerId, text }) => `[${formatSecondsToTime(start)}] ${getSpeakerName(meeting, speakerId)}: ${text}`);
}
