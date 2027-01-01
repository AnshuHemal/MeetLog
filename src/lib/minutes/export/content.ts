import { formatMeetingTime } from "@/lib/meeting-details/format";
import { pluralize } from "@/lib/utils";
import type { MinutesLine, MinutesRecord } from "../record";
import { groupByTopic, NO_TOPIC, readPointText, SECTIONS, type PointText } from "../sections";
import type { MinutesPlace, MinutesVersionInfo } from "../types";

/** Documents are in English, like the MOM itself. */
const LOCALE = "en-US";

const NOT_ENTERED = "Not entered";

export type ContentBlock =
  | { type: "subheading"; text: string }
  | { type: "list"; isNumbered: boolean; points: PointText[] }
  | { type: "checklist"; points: { text: string; isDone: boolean }[] }
  | { type: "actions"; columns: string[]; rows: string[][] };

export interface ContentSection {
  heading: string;
  blocks: ContentBlock[];
}

/** What stands in the document, in the MoM format of the company. Word and PDF only differ in how they draw it. */
export interface MinutesContent {
  title: string;
  /** "Nov 24, 2026 · Jay" */
  byline: string;
  summary: string[];
  details: { heading: string; columns: string[]; rows: [name: string, value: string][]; project: string | null };
  /** Only those with something in them. */
  sections: ContentSection[];
  /** "Version 2, Dec 31, 2026". Stands at the bottom of each page. */
  stamp: string;
  fileName: string;
}

const formatDay = (date: string | Date, timeZone: string) => new Date(date).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric", timeZone });

/** "about 45 min" */
function formatLength(seconds: number): string | null {
  if (seconds <= 0) return null; // Not known
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "less than 1 min";
  const hours = Math.floor(minutes / 60);
  return `about ${[hours > 0 && `${hours} h`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(" ")}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Nov 25, 2026, morning" */
const formatDue = ({ dueDate, dueText }: MinutesLine) =>
  [dueDate && formatDay(dueDate, "UTC"), dueText && (dueDate ? dueText.charAt(0).toLowerCase() + dueText.slice(1) : dueText)].filter(Boolean).join(", ") || "Not set";

/** Without a version, it is a draft. */
export function getContent(record: MinutesRecord, version: MinutesVersionInfo | null): MinutesContent {
  const { title, heldAt, durationSeconds, mode, timeZone, attendees, unnamed, lines } = record;
  const getLines = (place: MinutesPlace) => lines.filter((line) => line.place === place);
  const getTexts = (place: MinutesPlace) => getLines(place).map(({ text }) => text);

  const people = attendees.map(({ name, company }) => (company ? `${name} (${company})` : name));
  if (unnamed > 0) people.push(`${pluralize(unnamed, "person", "people")} without a name`);
  const length = formatLength(durationSeconds);

  return {
    title: `MoM – ${title}`,
    byline: [heldAt && formatDay(heldAt, timeZone), version ? version.finalizedBy : "Draft"].filter(Boolean).join(" · "),
    summary: getTexts("SUMMARY"),
    details: {
      heading: "Meeting details",
      columns: ["", heldAt ? `${formatDay(heldAt, timeZone)}, ${formatMeetingTime(heldAt, durationSeconds, LOCALE, timeZone)}` : "Date and time not entered"],
      rows: [
        mode ? ["Mode / length", [mode, length].filter(Boolean).join(", ")] : ["Length", length ? capitalize(length) : NOT_ENTERED],
        ["Attendees", people.join(", ") || NOT_ENTERED],
        ["Purpose", getTexts("AGENDA").join("; ") || NOT_ENTERED],
      ],
      project: getTexts("PROJECT").join("; ") || null,
    },
    sections: SECTIONS.flatMap(({ place, title: heading }) => createSections(place, heading, getLines(place))),
    stamp: version ? `Version ${version.number}, ${formatDay(version.finalizedAt, timeZone)}` : `Draft, ${formatDay(new Date(), timeZone)}`,
    fileName: getFileName(record, version),
  };
}

const withoutLead = (text: string): PointText => {
  const { lead, rest, details } = readPointText(text);
  return { lead: "", rest: [lead, rest].filter(Boolean).join(" "), details };
};

function createSections(place: MinutesPlace, heading: string, lines: MinutesLine[]): ContentSection[] {
  if (lines.length === 0) return [];
  switch (place) {
    case "SUMMARY":
    case "AGENDA":
    case "PROJECT":
      return []; // At the top of the document
    case "DISCUSSED":
      return groupByTopic(lines).map(({ name, subtopics }) => ({
        heading: name || NO_TOPIC,
        blocks: subtopics.flatMap(({ name: subheading, isNumbered, items }): ContentBlock[] => [
          ...(subheading ? [{ type: "subheading" as const, text: subheading }] : []),
          { type: "list", isNumbered, points: items.map(({ text }) => readPointText(text)) },
        ]),
      }));
    case "ACTION":
      return [{ heading, blocks: [{ type: "actions", columns: ["#", "Action", "Owner", "Due"], rows: lines.map((line, index) => [`${index + 1}`, line.text, line.ownerName ?? "Not named", formatDue(line)]) }] }];
    case "CHECKLIST":
      return [{ heading, blocks: [{ type: "checklist", points: lines.map(({ text, isDone }) => ({ text, isDone })) }] }];
    case "OPEN":
      return [{ heading, blocks: [{ type: "list", isNumbered: false, points: lines.map(({ text, ownerName }) => withoutLead(ownerName ? addOwner(text, ownerName) : text)) }] }];
    default:
      return [{ heading, blocks: [{ type: "list", isNumbered: place === "CONCLUSION", points: lines.map(({ text }) => readPointText(text)) }] }];
  }
}

/** Behind the question, and before the lines below it. */
function addOwner(text: string, ownerName: string): string {
  const [first, ...others] = text.split("\n");
  return [`${first.trimEnd()} (${ownerName})`, ...others].join("\n");
}

/** "MoM - Offer and portal - 2026-12-30 - v1" */
function getFileName({ title, heldAt, timeZone }: MinutesRecord, version: MinutesVersionInfo | null): string {
  const name = title.replace(/[<>:"/\\|?*\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  const day = heldAt && new Date(heldAt).toLocaleDateString("en-CA", { timeZone }); // 2026-12-30
  return ["MoM", name, day, version ? `v${version.number}` : "draft"].filter(Boolean).join(" - ");
}
