import type { MinutesSection } from "@/generated/prisma/enums";
import { MAX_TASK_LENGTH } from "@/lib/tasks/types";
import type { PointExtras } from "./sections";

/** The same as for a task, because a point can become one. */
export const MAX_POINT_LENGTH = MAX_TASK_LENGTH;
export const MAX_TOPIC_LENGTH = 120;

/** Where a point can be. What has to be done is a task of the meeting, not a point of its own. */
export type MinutesPlace = MinutesSection | "ACTION";

export interface MinutesPoint extends PointExtras {
  id: string;
  section: MinutesSection;
  text: string;
  /** Who clears up an open point. */
  ownerName: string | null;
  /** The moment in the recording, in seconds. */
  saidAt: number | null;
  /** Nobody has changed it since the AI wrote it. */
  isFromAi: boolean;
}

export interface Minutes {
  /** Null while there is no draft yet. */
  draftedAt: string | null;
  isDrafting: boolean;
  /** Why the last draft failed. */
  error: string | null;
  points: MinutesPoint[];
  /** Nobody can change it until it is opened again. */
  isFinal: boolean;
  /** Every version that was final, the newest first. */
  versions: MinutesVersionInfo[];
}

export interface MinutesVersionInfo {
  number: number;
  finalizedAt: string;
  /** Null when this person has no account anymore. */
  finalizedBy: string | null;
}

/** What was said at a moment, by the second at which the line begins. */
export type Quotes = Record<number, { speaker: string; text: string }>;
