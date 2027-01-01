import { formatMeetingDay, formatMeetingTime } from "@/lib/meeting-details/format";
import { pluralize } from "@/lib/utils";
import type { MinutesRecord } from "../record";
import { SECTIONS } from "../sections";
import type { MinutesPlace } from "../types";

/** Documents are in English, like the MOM itself. */
const LOCALE = "en-US";

const NOT_ENTERED = "Not entered";
const NOT_NAMED = "Not named";

/** Without a version, it is a draft. */
export interface VersionStamp {
  number: number;
  finalizedAt: string;
}

export interface ContentSection {
  place: MinutesPlace;
  heading: string;
  /** Only for a table. A list has none. */
  columns: string[];
  /** One cell for a list, one for each column in a table. */
  rows: string[][];
}

/** What stands in the document. Word and PDF only differ in how they draw it. */
export interface MinutesContent {
  title: string;
  /** "Final, version 2, December 31, 2026" */
  status: string;
  facts: { name: string; value: string }[];
  sections: ContentSection[];
  fileName: string;
}

const COLUMNS: Partial<Record<string, string[]>> = {
  OPEN: ["Open point", "Owner"],
  ACTION: ["What has to be done", "Owner", "Due date"],
};

const formatDay = (date: Date, timeZone: string) => date.toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone });

export function getContent(record: MinutesRecord, version: VersionStamp | null): MinutesContent {
  const { title, heldAt, durationSeconds, timeZone, attendees, unnamed, lines } = record;
  const people = attendees.map(({ name, company }) => (company ? `${name} (${company})` : name));
  if (unnamed > 0) people.push(`${pluralize(unnamed, "person", "people")} without a name`);

  const values = [
    heldAt ? formatMeetingDay(heldAt, LOCALE, timeZone) : NOT_ENTERED,
    heldAt ? formatMeetingTime(heldAt, durationSeconds, LOCALE, timeZone) : NOT_ENTERED,
    people.join(", ") || NOT_ENTERED,
  ];

  return {
    title,
    status: version
      ? `Final, version ${version.number}, ${formatDay(new Date(version.finalizedAt), timeZone)}`
      : `Draft, ${formatDay(new Date(), timeZone)}`,
    facts: ["Date", "Time", "Attendees"].map((name, index) => ({ name: `${index + 1}. ${name}`, value: values[index] })),
    sections: SECTIONS.map(({ place, number, title: name }) => ({
      place,
      heading: `${number}. ${name}`,
      columns: COLUMNS[place] ?? [],
      rows: lines
        .filter((line) => line.place === place)
        .map(({ text, ownerName, dueDate }) =>
          [text, ownerName ?? NOT_NAMED, dueDate ? formatDay(new Date(dueDate), "UTC") : "Not set"].slice(0, COLUMNS[place]?.length ?? 1),
        ),
    })),
    fileName: getFileName(record, version),
  };
}

/** "MOM - Offer and portal - 2026-12-30 - v1" */
function getFileName({ title, heldAt, timeZone }: MinutesRecord, version: VersionStamp | null): string {
  const name = title.replace(/[<>:"/\\|?*\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  const day = heldAt && new Date(heldAt).toLocaleDateString("en-CA", { timeZone }); // 2026-12-30
  return ["MOM", name, day, version ? `v${version.number}` : "draft"].filter(Boolean).join(" - ");
}
