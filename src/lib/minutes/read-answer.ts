import type { MinutesSection } from "@/generated/prisma/enums";
import { findQuote } from "@/lib/chat/find-quote";
import { MAX_ASSIGNEE_LENGTH } from "@/lib/tasks/types";
import { isSameTask, readTaskDetails, type TaskSuggestion } from "@/lib/tasks/server";
import type { MinutesAnswer } from "./prompt";
import { MAX_POINT_LENGTH } from "./types";

const MAX_POINTS = 100;

export interface DraftPoint {
  section: MinutesSection;
  text: string;
  ownerName: string | null;
  saidAt: number | null;
}

export interface Draft {
  points: DraftPoint[];
  tasks: TaskSuggestion[];
}

interface MeetingFacts {
  lines: { startTime: number; text: string }[];
  /** Everybody who was there. */
  people: string[];
  heldAt: Date | null;
}

const SECTIONS = {
  agenda: "AGENDA",
  discussed: "DISCUSSED",
  conclusions: "CONCLUSION",
  openPoints: "OPEN",
  notes: "NOTE",
} as const satisfies Partial<Record<keyof MinutesAnswer, MinutesSection>>;

const toText = (value: unknown, maxLength: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";

/** Takes from the answer of the AI what can be used, and looks up every source in the transcript. */
export function readAnswer(answer: unknown, meeting: MeetingFacts): Draft {
  const sections = (answer ?? {}) as Record<string, unknown>;

  const readList = (key: keyof MinutesAnswer) => {
    const texts = new Set<string>();
    return (Array.isArray(sections[key]) ? sections[key] : []).slice(0, MAX_POINTS).flatMap((entry: unknown) => {
      const fields = (typeof entry === "string" ? { text: entry } : (entry ?? {})) as Record<string, unknown>;
      const text = toText(fields.text, MAX_POINT_LENGTH);
      if (!text || texts.has(text.toLowerCase())) return [];
      texts.add(text.toLowerCase());
      return { text, saidAt: findSource(fields.source, meeting.lines), owner: readOwner(fields.owner, meeting.people), dueDate: fields.dueDate };
    });
  };

  const points: DraftPoint[] = Object.entries(SECTIONS).flatMap(([key, section]) =>
    readList(key as keyof typeof SECTIONS).map(({ text, saidAt, owner }) => ({
      section,
      text,
      saidAt,
      ownerName: section === "OPEN" ? owner : null,
    })),
  );
  const tasks = readList("actionPoints").map(({ text, saidAt, owner, dueDate }) => ({
    task: text,
    assignee: owner,
    saidAt,
    dueDate: readDueDate(dueDate, meeting.heldAt),
  }));
  return { points: withoutRepeats(points), tasks };
}

/** "Discussed" also gets what has a section of its own, because the sections are written at the same time. */
const withoutRepeats = (points: DraftPoint[]) =>
  points.filter(
    ({ section, text, saidAt }) =>
      section !== "DISCUSSED" ||
      saidAt === null ||
      !points.some((other) => other.section !== section && other.saidAt === saidAt && isSameTask(other.text, text)),
  );

/** The second at which the quoted line begins. Null when these words were never said. */
function findSource(source: unknown, lines: MeetingFacts["lines"]): number | null {
  const { time, words } = (source ?? {}) as Record<string, unknown>;
  const line = findQuote(lines, toText(words, MAX_POINT_LENGTH), readTime(toText(time, 20)));
  return line === null ? null : lines[line].startTime;
}

/** "12:34" and "01:12:34". The AI also writes the latter as "112:34". */
function readTime(text: string): number | null {
  const parts = text.replace(/[[\]]/g, "").split(":").map(Number);
  if (parts.length < 2 || parts.some(Number.isNaN)) return null;
  if (parts.length === 2 && parts[0] >= 100) parts.splice(0, 1, Math.floor(parts[0] / 100), parts[0] % 100);
  return parts.reduce((seconds, part) => seconds * 60 + part, 0);
}

const NOBODY = /^(null|none|nobody|unknown|unclear|unassigned|not (named|known|clear|said)|n\/?a|-)$/i;

/** The full name when only the first was written, as long as it fits one person. */
function readOwner(value: unknown, people: string[]): string | null {
  const name = toText(value, MAX_ASSIGNEE_LENGTH).replace(/\s*\([^)]*\)$/, "");
  if (!name || NOBODY.test(name)) return null;
  const typed = name.toLowerCase();
  const exact = people.find((person) => person.toLowerCase() === typed);
  const byFirstName = people.filter((person) => person.toLowerCase().split(" ")[0] === typed);
  return exact ?? (byFirstName.length === 1 ? byFirstName[0] : name);
}

const ONE_DAY_MS = 86_400_000;

/** Work cannot be due before the meeting. Then the AI has mistaken the year. */
function readDueDate(value: unknown, heldAt: Date | null): Date | null {
  const result = readTaskDetails({ dueDate: typeof value === "string" ? value.trim() : null });
  const date = "data" in result ? (result.data.dueDate ?? null) : null;
  return date && heldAt && date.getTime() < heldAt.getTime() - ONE_DAY_MS ? null : date;
}
