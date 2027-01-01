import type { MeetingMinutes, MinutesPoint as PointRow } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { readRecord, type MinutesRecord } from "./record";
import type { Minutes, MinutesPoint, Quotes } from "./types";

/** Longer than the server may work on a request. After this it was stopped. */
export const DRAFT_TIMEOUT_MS = 5 * 60_000;

export const pointOrder = [{ position: "asc" }, { createdAt: "asc" }] as const;

export const toPoint = ({ id, section, text, topic, subtopic, isStep, isDone, ownerName, saidAt, editedAt }: PointRow): MinutesPoint => ({
  id,
  section,
  text,
  topic,
  subtopic,
  isStep,
  isDone,
  ownerName,
  saidAt,
  isFromAi: editedAt === null,
});

const isRunning = ({ draftingSince }: Pick<MeetingMinutes, "draftingSince">) =>
  draftingSince !== null && Date.now() - draftingSince.getTime() < DRAFT_TIMEOUT_MS;

export async function loadMinutes(meetingId: string): Promise<Minutes> {
  const row = await prisma.meetingMinutes.findUnique({
    where: { meetingId },
    include: {
      points: { orderBy: [...pointOrder] },
      versions: { orderBy: { number: "desc" }, select: { number: true, createdAt: true, finalizedBy: { select: { name: true } } } },
    },
  });
  if (!row) return { draftedAt: null, isDrafting: false, error: null, points: [], isFinal: false, versions: [] };

  const isDrafting = isRunning(row);
  const wasStopped = row.draftingSince !== null && !isDrafting;
  return {
    draftedAt: row.draftedAt?.toISOString() ?? null,
    isDrafting,
    error: isDrafting ? null : wasStopped ? "Writing took too long and was stopped. Please try again." : row.draftError,
    points: row.points.map(toPoint),
    isFinal: row.finalizedAt !== null,
    versions: row.versions.map(({ number, createdAt, finalizedBy }) => ({ number, finalizedAt: createdAt.toISOString(), finalizedBy: finalizedBy?.name ?? null })),
  };
}

export async function loadVersion(meetingId: string, number: number): Promise<MinutesRecord | null> {
  const row = await prisma.minutesVersion.findFirst({ where: { number, minutes: { meetingId } }, select: { recordJson: true } });
  return row && readRecord(row.recordJson);
}

export async function isDraftRunning(meetingId: string): Promise<boolean> {
  const row = await prisma.meetingMinutes.findUnique({ where: { meetingId }, select: { draftingSince: true } });
  return row !== null && isRunning(row);
}

/** False when a draft is already being written, or the MOM is final. */
export async function takeDraftLease(meetingId: string): Promise<boolean> {
  const draftingSince = new Date();
  await prisma.meetingMinutes.createMany({ data: { meetingId }, skipDuplicates: true });
  const { count } = await prisma.meetingMinutes.updateMany({
    where: { meetingId, finalizedAt: null, OR: [{ draftingSince: null }, { draftingSince: { lt: new Date(draftingSince.getTime() - DRAFT_TIMEOUT_MS) } }] },
    data: { draftingSince, draftError: null },
  });
  return count > 0;
}

/** The lines that begin at these moments, to read what was said without listening. */
export async function loadQuotes(meetingId: string, seconds: number[], getName: (speakerId: string) => string): Promise<Quotes> {
  if (seconds.length === 0) return {};
  const lines = await prisma.transcriptSegment.findMany({
    where: { meetingId, startTime: { in: [...new Set(seconds)] } },
    select: { startTime: true, speakerId: true, text: true },
  });
  return Object.fromEntries(lines.map(({ startTime, speakerId, text }) => [startTime, { speaker: getName(speakerId), text }]));
}

/** For a new recording: what the AI wrote about the old one goes. What people wrote stays, and so do the versions. */
export async function resetMinutes(meetingId: string): Promise<void> {
  const minutes = { meetingId };
  await prisma.$transaction([
    prisma.minutesPoint.deleteMany({ where: { minutes, editedAt: null } }),
    prisma.minutesPoint.updateMany({ where: { minutes }, data: { saidAt: null } }),
    prisma.meetingMinutes.updateMany({ where: minutes, data: { draftedAt: null, draftingSince: null, draftError: null, finalizedAt: null } }),
  ]);
}
