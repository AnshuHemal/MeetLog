"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { MinutesPoint as PointRow } from "@/generated/prisma/client";
import { MinutesSection } from "@/generated/prisma/enums";
import { authorizeMeeting, type AccessDenied } from "@/lib/access";
import { cleanName, detailsInclude, toMeetingDetails } from "@/lib/meeting-details/server";
import { prisma } from "@/lib/prisma";
import { taskOrder, toTask } from "@/lib/tasks/server";
import { readTimeZone } from "@/lib/time-utils";
import { writeDraft } from "./draft";
import { toRecord } from "./record";
import { toItems } from "./sections";
import { isDraftRunning, pointOrder, takeDraftLease, toPoint } from "./server";
import { MAX_POINT_LENGTH, type MinutesPlace, type MinutesPoint } from "./types";

type Result = { success: true } | AccessDenied;

const DONE: Result = { success: true };
const fail = (error: string): AccessDenied => ({ success: false, error });
const NOT_FOUND = "This point was not found. It may have been deleted.";
const IS_FINAL = "This MOM is final. Open it again to change it.";

const isSection = (value: unknown): value is MinutesSection => typeof value === "string" && Object.hasOwn(MinutesSection, value);

/**
 * Starts writing the minutes and returns right away, so that the person can close the page.
 * Pages that use it export `maxDuration = 300`.
 */
export async function startDraftAction(meetingId: string, timeZone: string): Promise<Result> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  const id = String(meetingId);

  const meeting = await prisma.meeting.findUnique({ where: { id }, select: { status: true, minutes: { select: { finalizedAt: true } }, _count: { select: { segments: true } } } });
  if (meeting?.status !== "COMPLETED" || meeting._count.segments === 0) return fail("This meeting has no finished transcript.");
  if (meeting.minutes?.finalizedAt) return fail(IS_FINAL);

  if (await takeDraftLease(id)) after(() => writeDraft(id, String(timeZone)));
  await refreshPage(id, access.workspaceId);
  return DONE;
}

/**
 * Saves the MOM as it is now as a new version, and locks it. `timeZone` is the one in which its date
 * and time are written, for everybody who reads it.
 */
export async function finalizeMinutesAction(meetingId: string, timeZone: string): Promise<Result> {
  return changeMinutes(meetingId, async (minutesId, workspaceId, userId) => {
    const id = String(meetingId);
    if (await isDraftRunning(id)) return fail("The AI is still writing. Please wait until the draft is ready.");

    return prisma.$transaction(async (tx): Promise<Result> => {
      // Only one person can lock it, so two versions never get the same number
      const { count } = await tx.meetingMinutes.updateMany({
        where: { id: minutesId, finalizedAt: null, draftedAt: { not: null } },
        data: { finalizedAt: new Date() },
      });
      if (count === 0) return fail("Somebody else has just marked this MOM as final.");

      const { points, versions, meeting } = await tx.meetingMinutes.findUniqueOrThrow({
        where: { id: minutesId },
        select: {
          points: { orderBy: [...pointOrder] },
          versions: { orderBy: { number: "desc" }, take: 1 },
          meeting: { select: { title: true, durationSeconds: true, heldAt: true, createdAt: true, ...detailsInclude, actionItems: { orderBy: taskOrder } } },
        },
      });
      const record = toRecord({
        title: meeting.title,
        durationSeconds: meeting.durationSeconds,
        details: toMeetingDetails(meeting),
        items: toItems(points.map(toPoint), meeting.actionItems.map(toTask)),
        timeZone: readTimeZone(timeZone),
      });

      // Opened again without a change: the old version is still right
      const recordJson = JSON.stringify(record);
      const last = versions.at(0);
      if (last?.recordJson !== recordJson) {
        await tx.minutesVersion.create({ data: { minutesId, number: (last?.number ?? 0) + 1, recordJson, finalizedById: userId } });
      }
      return DONE;
    });
  });
}

/** Lets people change a final MOM. The version stays, and the next one gets a new number. */
export async function reopenMinutesAction(meetingId: string): Promise<Result> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  await prisma.meetingMinutes.updateMany({ where: { meetingId: String(meetingId) }, data: { finalizedAt: null } });
  await refreshPage(String(meetingId), access.workspaceId);
  return DONE;
}

export async function isDraftRunningAction(meetingId: string): Promise<boolean> {
  const access = await authorizeMeeting(meetingId, "VIEWER");
  return access.success && isDraftRunning(String(meetingId));
}

interface PointInput {
  /** Missing for a new point. */
  id?: string;
  section: MinutesSection;
  text: string;
  ownerName: string | null;
}

export async function savePointAction(meetingId: string, input: PointInput): Promise<Result> {
  const text = readText(input?.text);
  if ("error" in text) return fail(text.error);
  const ownerName = cleanName(input?.ownerName) || null;

  return changeMinutes(meetingId, async (minutesId) => {
    if (input.id !== undefined) {
      const { count } = await prisma.minutesPoint.updateMany({
        where: { id: String(input.id), minutesId },
        data: { text: text.value, ownerName, editedAt: new Date() },
      });
      return count > 0 ? DONE : fail(NOT_FOUND);
    }
    if (!isSection(input.section)) return fail("Unknown section.");
    await addPoint(minutesId, { section: input.section, text: text.value, ownerName, saidAt: null });
    return DONE;
  });
}

export async function deletePointAction(meetingId: string, pointId: string): Promise<Result> {
  return changeMinutes(meetingId, async (minutesId) => {
    await prisma.minutesPoint.deleteMany({ where: { id: String(pointId), minutesId } });
    return DONE;
  });
}

/** Brings a deleted point back to where it was. */
export async function restorePointAction(meetingId: string, point: MinutesPoint, index: number): Promise<Result> {
  const text = readText(point?.text);
  if ("error" in text) return fail(text.error);
  if (!isSection(point.section)) return fail("Unknown section.");
  const { section, ownerName, saidAt } = point;

  return changeMinutes(meetingId, async (minutesId) => {
    const row = await addPoint(minutesId, { section, text: text.value, ownerName: cleanName(ownerName) || null, saidAt: readSeconds(saidAt) });
    await placeAt(row, Number(index));
    return DONE;
  });
}

/** One place up or down within its section. */
export async function shiftPointAction(meetingId: string, pointId: string, by: 1 | -1): Promise<Result> {
  return changeMinutes(meetingId, async (minutesId) => {
    const row = await prisma.minutesPoint.findFirst({ where: { id: String(pointId), minutesId } });
    if (!row) return fail(NOT_FOUND);
    const ids = await loadOrder(row);
    await placeAt(row, ids.indexOf(row.id) + (Number(by) > 0 ? 1 : -1));
    return DONE;
  });
}

/** To another section. An open point can turn out to be work to do, and the other way round. */
export async function movePointAction(meetingId: string, from: { place: MinutesPlace; id: string }, to: MinutesPlace): Promise<Result> {
  if (to !== "ACTION" && !isSection(to)) return fail("Unknown section.");
  const id = String(from?.id);

  return changeMinutes(meetingId, async (minutesId, workspaceId) => {
    const where = { id, meetingId: String(meetingId) };
    const source =
      from.place === "ACTION"
        ? await prisma.actionItem.findFirst({ where }).then((task) => task && { text: task.taskDescription, ownerName: task.assigneeName, saidAt: task.saidAt })
        : await prisma.minutesPoint.findFirst({ where: { id, minutesId }, select: { text: true, ownerName: true, saidAt: true } });
    if (!source) return fail(NOT_FOUND);
    if (from.place === to) return DONE;

    await prisma.$transaction(async (tx) => {
      if (from.place === "ACTION") await tx.actionItem.deleteMany({ where });
      else await tx.minutesPoint.deleteMany({ where: { id, minutesId } });

      if (to === "ACTION") {
        const { text: taskDescription, ownerName: assigneeName, saidAt } = source;
        await tx.actionItem.create({ data: { meetingId: String(meetingId), taskDescription, assigneeName, saidAt, editedAt: new Date() } });
      } else await addPoint(minutesId, { ...source, section: to }, tx);
    });
    if (from.place === "ACTION" || to === "ACTION") await refreshWorkspace(workspaceId);
    return DONE;
  });
}

type Database = Pick<typeof prisma, "minutesPoint">;

/** Everything here needs the same: somebody who may edit, and minutes that are there and not final. */
async function changeMinutes(meetingId: string, change: (minutesId: string, workspaceId: string, userId: string) => Promise<Result>): Promise<Result> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;
  const minutes = await prisma.meetingMinutes.findUnique({ where: { meetingId: String(meetingId) }, select: { id: true, finalizedAt: true } });
  if (!minutes) return fail("This meeting has no MOM yet.");
  if (minutes.finalizedAt) return fail(IS_FINAL);

  const result = await change(minutes.id, access.workspaceId, access.user.id);
  if (result.success) await refreshPage(String(meetingId), access.workspaceId);
  return result;
}

function readText(value: unknown): { value: string } | { error: string } {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return { error: "Please write something." };
  return text.length > MAX_POINT_LENGTH ? { error: `A point can have up to ${MAX_POINT_LENGTH} characters.` } : { value: text };
}

const readSeconds = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);

/** At the end of its section. */
async function addPoint(
  minutesId: string,
  point: Pick<PointRow, "section" | "text" | "ownerName" | "saidAt">,
  db: Database = prisma,
): Promise<PointRow> {
  const last = await db.minutesPoint.aggregate({ where: { minutesId, section: point.section }, _max: { position: true } });
  return db.minutesPoint.create({ data: { ...point, minutesId, position: (last._max.position ?? -1) + 1, editedAt: new Date() } });
}

async function loadOrder({ minutesId, section }: Pick<PointRow, "minutesId" | "section">): Promise<string[]> {
  const rows = await prisma.minutesPoint.findMany({ where: { minutesId, section }, orderBy: [...pointOrder], select: { id: true } });
  return rows.map(({ id }) => id);
}

/** Numbers the whole section anew: after a second draft, two points can have the same number. */
async function placeAt(row: PointRow, index: number): Promise<void> {
  const others = (await loadOrder(row)).filter((id) => id !== row.id);
  const ids = others.toSpliced(Math.max(0, Math.min(others.length, Number.isInteger(index) ? index : others.length)), 0, row.id);
  await prisma.$transaction(ids.map((id, position) => prisma.minutesPoint.updateMany({ where: { id }, data: { position } })));
}

async function refreshPage(meetingId: string, workspaceId: string): Promise<void> {
  const slug = await loadSlug(workspaceId);
  if (slug) revalidatePath(`/workspace/${slug}/meetings/${meetingId}`, "layout");
}

/** Tasks are also in the meeting and in Analytics. */
async function refreshWorkspace(workspaceId: string): Promise<void> {
  const slug = await loadSlug(workspaceId);
  if (slug) revalidatePath(`/workspace/${slug}`, "layout");
}

const loadSlug = async (workspaceId: string) =>
  (await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { slug: true } }))?.slug;
