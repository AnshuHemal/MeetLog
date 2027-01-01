import { getAttendees, type MeetingDetails, type Person } from "@/lib/meeting-details/types";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { NO_EXTRAS, SECTIONS, type MinutesItem } from "./sections";

/** What the table "Meeting details" says about the meeting. */
export interface MinutesFactsData {
  heldAt: string | null;
  durationSeconds: number;
  /** How people met. Null while nobody has said so. */
  mode: string | null;
  /** In which date and time are written. Without it, in the one of the reader. */
  timeZone?: string;
  attendees: Person[];
  /** Speakers nobody has named. */
  unnamed: number;
}

export type MinutesLine = Omit<MinutesItem, "id" | "isFromAi">;

/** A whole MOM on its own, without the meeting: for documents, and for versions that never change again. */
export interface MinutesRecord extends MinutesFactsData {
  title: string;
  timeZone: string;
  lines: MinutesLine[];
}

export const countUnnamed = ({ speakers }: Pick<MeetingDetails, "speakers">) => speakers.filter(({ name }) => isDefaultSpeakerName(name)).length;

export const toFacts = (details: MeetingDetails, durationSeconds: number): MinutesFactsData => ({
  heldAt: details.heldAt,
  durationSeconds,
  mode: details.mode,
  attendees: getAttendees(details),
  unnamed: countUnnamed(details),
});

interface RecordSource {
  title: string;
  durationSeconds: number;
  details: MeetingDetails;
  items: MinutesItem[];
  timeZone: string;
}

export function toRecord({ title, durationSeconds, details, items, timeZone }: RecordSource): MinutesRecord {
  return {
    title,
    ...toFacts(details, durationSeconds),
    timeZone,
    lines: SECTIONS.flatMap((section) =>
      items
        .filter(({ place }) => place === section.place)
        .map((item): MinutesLine => {
          const { place, text, topic, subtopic, isStep, isDone, ownerName, dueDate, dueText, saidAt } = item;
          return { place, text, topic, subtopic, isStep, isDone, ownerName, dueDate, dueText, saidAt };
        }),
    ),
  };
}

/** A version as it was saved. Those from before the current format do not have everything. */
export function readRecord(json: string): MinutesRecord {
  const record = JSON.parse(json) as MinutesRecord;
  return { ...record, mode: record.mode ?? null, lines: record.lines.map((line) => ({ ...NO_EXTRAS, ...line, dueText: line.dueText ?? null })) };
}
