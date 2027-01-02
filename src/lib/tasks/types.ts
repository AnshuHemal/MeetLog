import type { ActionItemPriority, ActionItemStatus } from "@/generated/prisma/enums";

export const MAX_TASK_LENGTH = 1000;
export const MAX_ASSIGNEE_LENGTH = 80;
export const MAX_DUE_TEXT_LENGTH = 60;

/** What a person can change. */
export interface TaskDetails {
  taskDescription: string;
  /** A name, because most people in a meeting have no account. The name of a member is connected to theirs. */
  assigneeName: string | null;
  /** A calendar day such as "2027-01-05". It is the same day everywhere in the world. */
  dueDate: string | null;
  /** In words, such as "Before V2" or "morning". Next to the day, or instead of it. */
  dueText: string | null;
  priority: ActionItemPriority;
  status: ActionItemStatus;
}

export interface Task extends TaskDetails {
  id: string;
  meetingId: string;
  /** The moment in the recording where it was said, in seconds. */
  saidAt: number | null;
  /** The person has an account in the workspace. */
  isForMember: boolean;
  /** Nobody has changed it since the AI wrote it. */
  isFromAi: boolean;
  createdAt: string;
}

export const NEW_TASK: TaskDetails = {
  taskDescription: "",
  assigneeName: null,
  dueDate: null,
  dueText: null,
  priority: "MEDIUM",
  status: "PENDING",
};
