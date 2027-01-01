"use server";

import { revalidatePath } from "next/cache";
import { authorizeMeeting, type AccessDenied } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { taskOrder, toTask } from "@/lib/tasks/server";
import type { Task } from "@/lib/tasks/types";
import { renameSpeakers } from "./rename";
import { HELD_AT_ERROR, cleanName, detailsInclude, readHeldAt, readMode, readOthers, toMeetingDetails } from "./server";
import type { MeetingDetails, Person } from "./types";

const TRANSACTION = { timeout: 20_000, maxWait: 10_000 };

type SaveResult = { success: true; details: MeetingDetails; tasks: Task[] } | AccessDenied;

/** Saves when the meeting was and who was there. A speaker without a name keeps the old one. */
export async function saveMeetingDetailsAction(
  meetingId: string,
  input: Pick<MeetingDetails, "heldAt" | "mode" | "speakers" | "others">,
): Promise<SaveResult> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  const id = String(meetingId);

  const heldAt = readHeldAt(input?.heldAt);
  if (heldAt === undefined) return { success: false, error: HELD_AT_ERROR };

  const labels = await prisma.speakerLabel.findMany({ where: { meetingId: id }, select: { speakerId: true, displayName: true } });
  const entered = new Map((Array.isArray(input?.speakers) ? input.speakers : []).map((speaker) => [String(speaker?.speakerId), speaker]));
  const speakers = labels
    .filter(({ speakerId }) => entered.has(speakerId))
    .map(({ speakerId, displayName }) => ({
      speakerId,
      name: cleanName(entered.get(speakerId)?.name) || displayName,
      company: cleanName(entered.get(speakerId)?.company) || null,
    }));
  const others = readOthers(input?.others, speakers.map(({ name }) => name));

  await prisma.$transaction(async (tx) => {
    await tx.meeting.update({ where: { id }, data: { heldAt, mode: readMode(input?.mode) } });
    await renameSpeakers(tx, id, speakers);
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

/** Everybody the workspace already knows, the most frequent first, to choose from while typing. */
export async function loadKnownPeopleAction(meetingId: string): Promise<Person[]> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return [];
  const inWorkspace = { meeting: { workspaceId: access.workspaceId } };

  const [speakers, others, members] = await Promise.all([
    prisma.speakerLabel.groupBy({ by: ["displayName", "company"], where: inWorkspace, _count: true }),
    prisma.meetingAttendee.groupBy({ by: ["name", "company"], where: inWorkspace, _count: true }),
    prisma.workspaceMember.findMany({ where: { workspaceId: access.workspaceId }, select: { user: { select: { name: true } } } }),
  ]);

  const people = new Map<string, Person & { count: number }>();
  const add = (name: string, company: string | null, count: number) => {
    if (isDefaultSpeakerName(name)) return;
    const known = people.get(name.toLowerCase());
    people.set(name.toLowerCase(), { name: known?.name ?? name, company: known?.company ?? company, count: (known?.count ?? 0) + count });
  };
  for (const { displayName, company, _count } of speakers) add(displayName, company, _count);
  for (const { name, company, _count } of others) add(name, company, _count);
  for (const { user } of members) add(user.name, null, 0);
  return [...people.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map(({ name, company }) => ({ name, company }));
}
