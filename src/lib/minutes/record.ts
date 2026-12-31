import { getAttendees, type MeetingDetails, type Person } from "@/lib/meeting-details/types";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { SECTIONS, type MinutesItem } from "./sections";

/** Points 1 to 3 of a MOM. */
export interface MinutesFactsData {
  heldAt: string | null;
  durationSeconds: number;
  /** In which date and time are written. Without it, in the one of the reader. */
  timeZone?: string;
  attendees: Person[];
  /** Speakers nobody has named. */
  unnamed: number;
}

/** A whole MOM on its own, without the meeting: for documents, and for versions that never change again. */
export interface MinutesRecord extends MinutesFactsData {
  title: string;
  timeZone: string;
  lines: Omit<MinutesItem, "id" | "isFromAi">[];
}

export const countUnnamed = ({ speakers }: Pick<MeetingDetails, "speakers">) => speakers.filter(({ name }) => isDefaultSpeakerName(name)).length;

export const toFacts = (details: MeetingDetails, durationSeconds: number): MinutesFactsData => ({
  heldAt: details.heldAt,
  durationSeconds,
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
        .map(({ place, text, ownerName, dueDate, saidAt }) => ({ place, text, ownerName, dueDate, saidAt })),
    ),
  };
}
