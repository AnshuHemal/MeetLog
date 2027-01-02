import type { ActionItem, Prisma } from "@/generated/prisma/client";
import { ActionItemPriority, ActionItemStatus } from "@/generated/prisma/enums";
import { loadMemberFinder, ofMeeting } from "@/lib/tasks/members";
import { MAX_ASSIGNEE_LENGTH, MAX_DUE_TEXT_LENGTH, MAX_TASK_LENGTH, type Task } from "@/lib/tasks/types";

/** A database row in the form the screens use, with plain text instead of dates. */
export function toTask(row: Omit<ActionItem, "updatedAt">): Task {
  const { id, meetingId, taskDescription, assigneeName, assigneeMemberId, dueDate, dueText, priority, status, saidAt, editedAt, createdAt } = row;
  return {
    id,
    meetingId,
    taskDescription,
    assigneeName,
    dueDate: dueDate?.toISOString().slice(0, 10) ?? null,
    dueText,
    priority,
    status,
    saidAt,
    isForMember: assigneeMemberId !== null,
    isFromAi: editedAt === null,
    createdAt: createdAt.toISOString(),
  };
}

/** In the order they came up. Those of one draft are saved at the same moment. */
export const taskOrder: Prisma.ActionItemOrderByWithRelationInput[] = [{ createdAt: "asc" }, { saidAt: { sort: "asc", nulls: "last" } }];

type TaskData = Partial<Pick<ActionItem, "taskDescription" | "assigneeName" | "dueDate" | "dueText" | "priority" | "status">>;

/** Checks what came from the browser. Returns only known fields, or a message for the person. */
export function readTaskDetails(input: unknown): { data: TaskData } | { error: string } {
  const fields = (input ?? {}) as Record<string, unknown>;
  const data: TaskData = {};

  if (fields.taskDescription !== undefined) {
    const text = typeof fields.taskDescription === "string" ? fields.taskDescription.trim() : "";
    if (!text) return { error: "Please write what has to be done." };
    if (text.length > MAX_TASK_LENGTH) return { error: `A task can have up to ${MAX_TASK_LENGTH} characters.` };
    data.taskDescription = text;
  }
  if (fields.assigneeName !== undefined) {
    const name = typeof fields.assigneeName === "string" ? fields.assigneeName.replace(/\s+/g, " ").trim() : "";
    data.assigneeName = name.slice(0, MAX_ASSIGNEE_LENGTH) || null;
  }
  if (fields.dueDate !== undefined) {
    const day = fields.dueDate;
    if (day === null || day === "") data.dueDate = null;
    else {
      const date = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
      // February 31 would quietly become March 3
      if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return { error: "This date does not exist." };
      data.dueDate = date;
    }
  }
  if (fields.dueText !== undefined) {
    const text = typeof fields.dueText === "string" ? fields.dueText.replace(/\s+/g, " ").trim() : "";
    data.dueText = text.slice(0, MAX_DUE_TEXT_LENGTH) || null;
  }
  if (fields.priority !== undefined) {
    if (!isOneOf(ActionItemPriority, fields.priority)) return { error: "Unknown priority." };
    data.priority = fields.priority;
  }
  if (fields.status !== undefined) {
    if (!isOneOf(ActionItemStatus, fields.status)) return { error: "Unknown status." };
    data.status = fields.status;
  }
  return { data };
}

const isOneOf = <T extends string>(values: Record<string, T>, value: unknown): value is T =>
  Object.values(values).includes(value as T);

export interface TaskSuggestion {
  task: string;
  assignee: string | null;
  dueDate?: Date | null;
  dueText?: string | null;
  saidAt?: number | null;
}

/** The minutes know the tasks better: with dates, and where they were said. So a new summary leaves them alone. */
export async function replaceTasksOfSummary(tx: Prisma.TransactionClient, meetingId: string, suggestions: TaskSuggestion[]): Promise<void> {
  const minutes = await tx.meetingMinutes.findFirst({ where: { meetingId, draftedAt: { not: null } }, select: { id: true } });
  if (!minutes && suggestions?.length > 0) await replaceAiTasks(tx, meetingId, suggestions);
}

/**
 * Writes the tasks the AI found. Those it wrote before are replaced. Tasks that a person added,
 * changed or finished stay, and are not suggested a second time.
 */
export async function replaceAiTasks(
  tx: Prisma.TransactionClient,
  meetingId: string,
  suggestions: TaskSuggestion[],
): Promise<void> {
  await tx.actionItem.deleteMany({ where: { meetingId, editedAt: null } });
  const kept = await tx.actionItem.findMany({ where: { meetingId }, select: { taskDescription: true } });
  const findMember = await loadMemberFinder(tx, ofMeeting(meetingId));

  await tx.actionItem.createMany({
    data: suggestions
      .filter(({ task }) => !kept.some(({ taskDescription }) => isSameTask(task, taskDescription)))
      .map(({ task, assignee, dueDate, dueText, saidAt }) => ({ meetingId, taskDescription: task, assigneeName: assignee || null, assigneeMemberId: findMember(assignee), dueDate, dueText, saidAt })),
  });
}

/**
 * The AI words a task a little differently every time, so more than half of the longer words of
 * both have to be the same. Short ones, such as "from" and "the", say nothing.
 */
export function isSameTask(a: string, b: string): boolean {
  const [wordsA, wordsB] = [a, b].map((text) => new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{4,}/gu) ?? []));
  if (wordsA.size === 0 || wordsB.size === 0) return a.trim().toLowerCase() === b.trim().toLowerCase();
  const shared = [...wordsA].filter((word) => wordsB.has(word)).length;
  return (2 * shared) / (wordsA.size + wordsB.size) > 0.5;
}
