"use server";

import { revalidatePath } from "next/cache";
import { authorizeMeeting, type AccessDenied } from "@/lib/access";
import { AiUnavailableError } from "@/lib/gemini-stream";
import { prisma } from "@/lib/prisma";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { taskOrder, toTask } from "@/lib/tasks/server";
import type { Task } from "@/lib/tasks/types";
import { readMerges, type SpeakerMerge } from "./merge";
import { renameSpeakers } from "./rename";
import { HELD_AT_ERROR, cleanName, detailsInclude, loadKnownPeople, readHeldAt, readMode, readOthers, toMeetingDetails } from "./server";
import { suggestNames } from "./suggest-names";
import type { KnownPerson, MeetingDetails, NameSuggestion } from "./types";

const TRANSACTION = { timeout: 20_000, maxWait: 10_000 };

type SaveResult = { success: true; details: MeetingDetails; tasks: Task[] } | AccessDenied;

/**
 * Saves when the meeting was and who was there. A speaker without a name keeps the old one.
 * `merges` puts voices together that belong to one person, which cannot be undone.
 */
export async function saveMeetingDetailsAction(
  meetingId: string,
  input: Pick<MeetingDetails, "heldAt" | "mode" | "speakers" | "others"> & { merges?: SpeakerMerge[] },
): Promise<SaveResult> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  const id = String(meetingId);

  const heldAt = readHeldAt(input?.heldAt);
  if (heldAt === undefined) return { success: false, error: HELD_AT_ERROR };

  const labels = await prisma.speakerLabel.findMany({ where: { meetingId: id }, select: { speakerId: true, displayName: true } });
  const merges = readMerges(input?.merges, labels.map(({ speakerId }) => speakerId));
  const entered = new Map((Array.isArray(input?.speakers) ? input.speakers : []).map((speaker) => [String(speaker?.speakerId), speaker]));
  const speakers = labels
    .filter(({ speakerId }) => entered.has(speakerId) && !merges.has(speakerId))
    .map(({ speakerId, displayName }) => ({
      speakerId,
      name: cleanName(entered.get(speakerId)?.name) || displayName,
      company: cleanName(entered.get(speakerId)?.company) || null,
    }));
  const others = readOthers(input?.others, speakers.map(({ name }) => name));

  await prisma.$transaction(async (tx) => {
    await tx.meeting.update({ where: { id }, data: { heldAt, mode: readMode(input?.mode) } });
    await renameSpeakers(tx, id, speakers, merges);
    await tx.meetingAttendee.deleteMany({ where: { meetingId: id } });
    await tx.meetingAttendee.createMany({ data: others.map((person, position) => ({ ...person, meetingId: id, position })) });
  }, TRANSACTION);
  return finish(id, access.workspaceId);
}

/** Names one speaker from within the transcript. */
export async function renameSpeakerAction(meetingId: string, speakerId: string, name: string): Promise<SaveResult> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  const id = String(meetingId);

  const newName = cleanName(name);
  if (!newName) return { success: false, error: "Please enter a name." };
  const isKnown = await prisma.transcriptSegment.findFirst({ where: { meetingId: id, speakerId: String(speakerId) }, select: { id: true } });
  if (!isKnown) return { success: false, error: "This speaker was not found." };

  await prisma.$transaction((tx) => renameSpeakers(tx, id, [{ speakerId: String(speakerId), name: newName }]), TRANSACTION);
  return finish(id, access.workspaceId);
}

async function finish(meetingId: string, workspaceId: string): Promise<SaveResult> {
  const [meeting, workspace] = await Promise.all([
    prisma.meeting.findUniqueOrThrow({
      where: { id: meetingId },
      select: { heldAt: true, mode: true, createdAt: true, ...detailsInclude, actionItems: { orderBy: taskOrder } },
    }),
    prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { slug: true } }),
  ]);
  revalidatePath(`/workspace/${workspace.slug}`, "layout"); // Names and dates are on most screens
  return { success: true, details: toMeetingDetails(meeting), tasks: meeting.actionItems.map(toTask) };
}

/** Everybody the workspace already knows, to choose from while typing. */
export async function loadKnownPeopleAction(meetingId: string): Promise<KnownPerson[]> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  return access.success ? loadKnownPeople(access.workspaceId) : [];
}

/** Asks the AI who the speakers without a name are. Nothing is saved: a person has to agree first. */
export async function suggestSpeakerNamesAction(meetingId: string): Promise<{ success: true; suggestions: NameSuggestion[] } | AccessDenied> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;

  const [meeting, known] = await Promise.all([
    prisma.meeting.findUniqueOrThrow({
      where: { id: String(meetingId) },
      select: { heldAt: true, mode: true, createdAt: true, ...detailsInclude, segments: { orderBy: { index: "asc" }, select: { speakerId: true, startTime: true, text: true } } },
    }),
    loadKnownPeople(access.workspaceId),
  ]);
  const { speakers, others } = toMeetingDetails(meeting);
  if (!speakers.some(({ name }) => isDefaultSpeakerName(name))) return { success: true, suggestions: [] };

  try {
    const knownNames = [...new Set([...others, ...known].map(({ name }) => name))];
    return { success: true, suggestions: await suggestNames({ speakers, lines: meeting.segments, knownNames }) };
  } catch (error) {
    console.error("[SPEAKERS] No suggestions:", error instanceof Error ? error.message : error);
    return { success: false, error: error instanceof AiUnavailableError ? "The AI is very busy right now. Please try again in a minute." : "No names could be suggested. Please try again." };
  }
}
