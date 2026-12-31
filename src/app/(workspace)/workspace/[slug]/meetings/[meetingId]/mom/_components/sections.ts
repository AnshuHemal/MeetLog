import type { MinutesPlace, MinutesPoint } from "@/lib/minutes/types";
import type { Task } from "@/lib/tasks/types";

export interface MinutesSectionInfo {
  place: MinutesPlace;
  /** As in the format of the company. Date, time and attendees are 1 to 3. */
  number: number;
  title: string;
  /** What belongs here. */
  about: string;
}

export const SECTIONS: MinutesSectionInfo[] = [
  { place: "AGENDA", number: 4, title: "Topic / Agenda", about: "What the meeting was about" },
  { place: "DISCUSSED", number: 5, title: "Discussed points", about: "Facts, figures and reasons that matter" },
  { place: "CONCLUSION", number: 6, title: "Conclusion", about: "What was decided or agreed" },
  { place: "OPEN", number: 7, title: "Open points", about: "What is still not answered, and who clears it up" },
  { place: "ACTION", number: 8, title: "Actionable points", about: "What has to be done, and by whom" },
  { place: "NOTE", number: 9, title: "Important notes", about: "Deadlines, risks and the next meeting" },
];

/** A line of the MOM: a point of its own, or a task of the meeting. */
export interface MinutesItem {
  id: string;
  place: MinutesPlace;
  text: string;
  ownerName: string | null;
  /** Only for work, such as "2027-01-05". */
  dueDate: string | null;
  saidAt: number | null;
  isFromAi: boolean;
}

export const toItems = (points: MinutesPoint[], tasks: Task[]): MinutesItem[] => [
  ...points.map(({ section, ...point }) => ({ ...point, place: section, dueDate: null })),
  ...tasks.map(({ id, taskDescription, assigneeName, dueDate, saidAt, isFromAi }) => ({
    id,
    place: "ACTION" as const,
    text: taskDescription,
    ownerName: assigneeName,
    dueDate,
    saidAt,
    isFromAi,
  })),
];

export const hasOwner = (place: MinutesPlace) => place === "OPEN" || place === "ACTION";
export const isWithoutOwner = ({ place, ownerName }: MinutesItem) => hasOwner(place) && !ownerName;
/** The AI could not show where this was said. The agenda sums up, so it has no single place. */
export const isUnproven = ({ place, isFromAi, saidAt }: MinutesItem) => place !== "AGENDA" && isFromAi && saidAt === null;
