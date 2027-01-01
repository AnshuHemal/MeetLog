import { formatMeetingDay } from "@/lib/meeting-details/format";
import type { MinutesRecord } from "../record";
import type { MinutesPlace } from "../types";
import { MAX_MESSAGE_LENGTH, MAX_SUBJECT_LENGTH } from "./types";

/** What the email says before anybody changes it. In English, like the MOM itself. */
const LOCALE = "en-US";

const HIGHLIGHTS: [MinutesPlace, string][] = [
  ["CONCLUSION", "key decisions"],
  ["ACTION", "action points"],
  ["OPEN", "open questions"],
];

/** The date and time that phones and recorders put at the end of a file name, such as "2027-01-01 12-46-19". */
const FILE_STAMP = /[\s_-]+\d{4}-\d{2}-\d{2}([\s_T-]+\d{2}[-:.]\d{2}([-:.]\d{2})?)?$/;

const getName = ({ title }: MinutesRecord) => title.replace(FILE_STAMP, "").trim() || title;
const getDay = ({ heldAt, timeZone }: MinutesRecord) => heldAt && formatMeetingDay(heldAt, LOCALE, timeZone);

export const getSubject = (record: MinutesRecord) => [`Minutes of Meeting: ${getName(record)}`, getDay(record)].filter(Boolean).join(", ").slice(0, MAX_SUBJECT_LENGTH);

export function getMessage(record: MinutesRecord, senderName: string | undefined): string {
  const day = getDay(record);
  const highlights = HIGHLIGHTS.filter(([place]) => record.lines.some((line) => line.place === place)).map(([, name]) => name);

  return [
    "Hello,",
    `Please find attached the minutes of our meeting "${getName(record)}"${day ? `, held on ${day}` : ""}.`,
    highlights.length > 0 && `The document covers the ${new Intl.ListFormat(LOCALE).format(highlights)}.`,
    "Please review it and let me know if anything needs to be corrected or added.",
    ["Kind regards,", senderName].filter(Boolean).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, MAX_MESSAGE_LENGTH);
}
