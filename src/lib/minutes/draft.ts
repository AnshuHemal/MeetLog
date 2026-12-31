import { toBlocks } from "@/lib/chat/meetings";
import { AiUnavailableError, askGeminiForData } from "@/lib/gemini-stream";
import { detailsInclude, toMeetingDetails } from "@/lib/meeting-details/server";
import { getAttendees } from "@/lib/meeting-details/types";
import { prisma } from "@/lib/prisma";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { isSameTask, replaceAiTasks } from "@/lib/tasks/server";
import { getDateFormatter } from "@/lib/time-utils";
import { getMinutesRequests } from "./prompt";
import { readAnswer, type Draft } from "./read-answer";

/**
 * Lets the AI write the minutes and saves them. Never throws: whoever waits for them sees the
 * reason on the page. `timeZone` tells on which day the meeting was.
 */
export async function writeDraft(meetingId: string, timeZone: string): Promise<void> {
  try {
    const meeting = await prisma.meeting.findUniqueOrThrow({
      where: { id: meetingId },
      include: { ...detailsInclude, segments: { orderBy: { index: "asc" }, select: { startTime: true, speakerId: true, text: true } } },
    });
    const details = toMeetingDetails(meeting);
    const unnamed = details.speakers.filter(({ name }) => isDefaultSpeakerName(name));
    const people = [...getAttendees(details), ...unnamed];

    const requests = getMinutesRequests({
      title: meeting.title,
      description: meeting.description,
      day: meeting.heldAt && getDateFormatter(timeZone)(meeting.heldAt),
      attendees: people.map(({ name, company }) => (company ? `${name} (${company})` : name)),
      transcript: toBlocks({ speakers: new Map(details.speakers.map(({ speakerId, name }) => [speakerId, name])) }, meeting.segments).join("\n"),
    });
    const answers = await Promise.all(
      requests.map(({ system, text, schema }) => askGeminiForData({ system, turns: [{ role: "user", text }], schema })),
    );

    const facts = { lines: meeting.segments, people: people.map(({ name }) => name), heldAt: meeting.heldAt };
    await saveDraft(meetingId, readAnswer(Object.assign({}, ...answers), facts));
  } catch (error) {
    console.error("[MINUTES] No draft:", error);
    const draftError =
      error instanceof AiUnavailableError
        ? "The AI is very busy right now. Please try again in a minute."
        : "The MOM could not be written. Please try again.";
    await prisma.meetingMinutes.updateMany({ where: { meetingId }, data: { draftingSince: null, draftError } }).catch(() => {});
  }
}

/** Replaces what the AI wrote before. What a person added or changed stays, and is not written a second time. */
async function saveDraft(meetingId: string, { points, tasks }: Draft): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      const { id: minutesId } = await tx.meetingMinutes.update({
        where: { meetingId },
        data: { draftingSince: null, draftedAt: new Date(), draftError: null },
        select: { id: true },
      });
      await tx.minutesPoint.deleteMany({ where: { minutesId, editedAt: null } });
      const kept = await tx.minutesPoint.findMany({ where: { minutesId }, select: { section: true, text: true } });

      await tx.minutesPoint.createMany({
        data: points
          .filter(({ section, text }) => !kept.some((other) => other.section === section && isSameTask(text, other.text)))
          .map((point, position) => ({ ...point, minutesId, position })),
      });
      if (tasks.length > 0) await replaceAiTasks(tx, meetingId, tasks);
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}
