"use server";

import { revalidatePath } from "next/cache";
import { authorizeMeeting, type AccessDenied } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { loadMemberFinder } from "@/lib/tasks/members";
import { readTaskDetails, toTask } from "@/lib/tasks/server";
import type { Task, TaskDetails } from "@/lib/tasks/types";

type TaskResult = { success: true; task: Task } | AccessDenied;

const fail = (error: string): AccessDenied => ({ success: false, error });

export async function createTaskAction(meetingId: string, details: TaskDetails): Promise<TaskResult> {
  return addTask(meetingId, details, { createdAt: new Date() });
}

/** Brings a deleted task back, with its place in the recording and its old date, because Analytics counts by it. */
export async function restoreTaskAction(task: Task): Promise<TaskResult> {
  const createdAt = new Date(String(task?.createdAt));
  const isValid = createdAt.getTime() <= Date.now(); // Also false for an unreadable date
  return addTask(task?.meetingId, task, {
    createdAt: isValid ? createdAt : new Date(),
    saidAt: Number.isFinite(task?.saidAt) ? task.saidAt : null,
  });
}

async function addTask(meetingId: string, details: TaskDetails, origin: { createdAt: Date; saidAt?: number | null }): Promise<TaskResult> {
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return access;

  const result = readTaskDetails(details);
  if ("error" in result) return fail(result.error);
  const { taskDescription, ...others } = result.data;
  if (!taskDescription) return fail("Please write what has to be done.");

  const findMember = await loadMemberFinder(prisma, { id: access.workspaceId });
  const row = await prisma.actionItem.create({
    data: { ...others, assigneeMemberId: findMember(others.assigneeName), taskDescription, meetingId: String(meetingId), ...origin, editedAt: new Date() },
  });
  await refreshPages(access.workspaceId);
  return { success: true, task: toTask(row) };
}

/** Changes only the given details. */
export async function updateTaskAction(taskId: string, changes: Partial<TaskDetails>): Promise<TaskResult> {
  const access = await authorizeTask(taskId);
  if (!access.success) return access;

  const result = readTaskDetails(changes);
  if ("error" in result) return fail(result.error);

  // The same name stays with the same member, even if that person has changed theirs since
  const { assigneeName } = result.data;
  const isForAnother = assigneeName !== undefined && assigneeName !== access.assigneeName;
  const assigneeMemberId = isForAnother ? (await loadMemberFinder(prisma, { id: access.workspaceId }))(assigneeName) : undefined;

  const row = await prisma.actionItem.update({ where: { id: String(taskId) }, data: { ...result.data, assigneeMemberId, editedAt: new Date() } });
  await refreshPages(access.workspaceId);
  return { success: true, task: toTask(row) };
}

export async function deleteTaskAction(taskId: string): Promise<{ success: true } | AccessDenied> {
  const access = await authorizeTask(taskId);
  if (!access.success) return access;

  await prisma.actionItem.deleteMany({ where: { id: String(taskId) } });
  await refreshPages(access.workspaceId);
  return { success: true };
}

async function authorizeTask(taskId: string) {
  const task = await prisma.actionItem.findUnique({ where: { id: String(taskId) }, select: { meetingId: true, assigneeName: true } });
  const access = await authorizeMeeting(task?.meetingId ?? "", "MEMBER");
  // Whoever may not see the task learns nothing about it.
  if (access.success) return { ...access, assigneeName: task?.assigneeName ?? null };
  return task ? access : fail("This task was not found. It may have been deleted.");
}

/** Tasks are in their meeting and in Analytics. */
async function refreshPages(workspaceId: string): Promise<void> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { slug: true } });
  if (workspace) revalidatePath(`/workspace/${workspace.slug}`, "layout");
}
