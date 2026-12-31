import type { ActionItemPriority, ActionItemStatus } from "@/generated/prisma/enums";

export const MAX_TASK_LENGTH = 1000;
export const MAX_ASSIGNEE_LENGTH = 80;

/** What a person can change. */
export interface TaskDetails {
  taskDescription: string;
  /** A name, not an account: most people in a meeting have none. */
  assigneeName: string | null;
  /** A calendar day such as "2027-01-05". It is the same day everywhere in the world. */
  dueDate: string | null;
  priority: ActionItemPriority;
  status: ActionItemStatus;
}

export interface Task extends TaskDetails {
  id: string;
  meetingId: string;
  /** The moment in the recording where it was said, in seconds. */
  saidAt: number | null;
  /** Nobody has changed it since the AI wrote it. */
  isFromAi: boolean;
  createdAt: string;
}

export const NEW_TASK: TaskDetails = {
  taskDescription: "",
  assigneeName: null,
  dueDate: null,
  priority: "MEDIUM",
  status: "PENDING",
};
