import type { MinutesSection } from "@/generated/prisma/enums";
import { findQuote } from "@/lib/chat/find-quote";
import { MAX_ASSIGNEE_LENGTH, MAX_DUE_TEXT_LENGTH } from "@/lib/tasks/types";
import { isSameTask, readTaskDetails, type TaskSuggestion } from "@/lib/tasks/server";
import type { MinutesAnswer } from "./prompt";
import { NO_EXTRAS, type PointExtras } from "./sections";
import { MAX_POINT_LENGTH, MAX_TOPIC_LENGTH } from "./types";

const MAX_POINTS = 100;

export interface DraftPoint extends PointExtras {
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

const toText = (value: unknown, maxLength: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
const toList = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, MAX_POINTS) : []);
const toFields = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;

/** Takes from the answer of the AI what can be used, and looks up every source in the transcript. */
export function readAnswer(answer: unknown, { lines, people, heldAt }: MeetingFacts): Draft {
  const sections = toFields(answer) as Partial<Record<keyof MinutesAnswer, unknown>>;

  /** Without those that are empty or there twice. */
  function readPoints(value: unknown) {
    const texts = new Set<string>();
    return toList(value).flatMap((entry) => {
      const fields = toFields(entry);
      const text = addDetails(readText(fields), fields.details);
      if (!text || texts.has(text.toLowerCase())) return [];
      texts.add(text.toLowerCase());
      return { fields, text, saidAt: findSource(fields.source, lines), owner: readOwner(fields.owner, people) };
    });
  }
  const toPoints = (section: MinutesSection, value: unknown, getExtras: (fields: Record<string, unknown>) => Partial<PointExtras> = () => ({})): DraftPoint[] =>
    readPoints(value).map(({ fields, text, saidAt, owner }) => ({
      ...NO_EXTRAS,
      ...getExtras(fields),
      section,
      text,
      saidAt,
      ownerName: section === "OPEN" ? owner : null,
    }));
  const toSinglePoint = (section: MinutesSection, text: unknown) => (NOTHING.test(toText(text, 50)) ? [] : toPoints(section, [{ text }]));

  const points = [
    ...toSinglePoint("SUMMARY", sections.summary),
    ...toSinglePoint("AGENDA", withoutDot(sections.purpose)),
    ...toSinglePoint("PROJECT", withoutDot(sections.project)),
    ...toPoints("STATUS", sections.status),
    ...toPoints("CONCLUSION", sections.decisions),
    ...toList(sections.topics).flatMap((entry) => {
      const { heading, subheading, isSequence, points: below } = toFields(entry);
      const topic = toText(heading, MAX_TOPIC_LENGTH) || null;
      const subtopic = topic && !NOTHING.test(toText(subheading, 50)) ? toText(subheading, MAX_TOPIC_LENGTH) || null : null;
      return toPoints("DISCUSSED", below, () => ({ topic, subtopic, isStep: isSequence === true }));
    }),
    ...toPoints("CHECKLIST", sections.checklist, ({ isDone }) => ({ isDone: isDone === true })),
    ...toPoints("OPEN", sections.openQuestions),
  ];
  const tasks = readPoints(sections.actionPoints).map(({ fields, text, saidAt, owner }) => {
    const dueDate = readDueDate(fields.dueDate, heldAt);
    return { task: withoutDot(text), assignee: owner, saidAt, dueDate, dueText: readDueText(fields.dueText, dueDate) };
  });
  return { points: withoutRepeats(points), tasks };
}

/** A single short line, such as a task, has no full stop at the end. The AI is not consistent about it. */
const withoutDot = (value: unknown) => toText(value, MAX_POINT_LENGTH).replace(/^([^.]*)\.$/, "$1");

/** The message in front ends like a sentence or a label. By that it is found again later, see readPointText. */
function readText({ text, message, explanation }: Record<string, unknown>): string {
  const lead = toText(message, MAX_POINT_LENGTH);
  const rest = NOTHING.test(toText(explanation, 50)) ? "" : toText(explanation, MAX_POINT_LENGTH);
  if (!lead) return rest || toText(text, MAX_POINT_LENGTH);
  return `${lead}${rest && !/[.:?!]$/.test(lead) ? "." : ""} ${rest}`.trim().slice(0, MAX_POINT_LENGTH);
}

/** One line for each below the point, as a person would write them. Only as many as fit. */
function addDetails(text: string, details: unknown): string {
  if (!text) return "";
  return toList(details).reduce<string>((all, detail) => {
    const line = toText(detail, MAX_POINT_LENGTH).replace(/^[-•]\s*/, "");
    return line && all.length + line.length + 3 <= MAX_POINT_LENGTH ? `${all}\n- ${line}` : all;
  }, text);
}

/** "Topics" also gets what has a section of its own, because the sections are written at the same time. */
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

/** What the AI writes instead of leaving something out. */
const NOTHING = /^(null|none|nobody|unknown|unclear|unassigned|not (named|known|clear|said|specified|mentioned)|n\/?a|-)\.?$/i;

/** The full name when only the first was written, as long as it fits one person. */
function readOwner(value: unknown, people: string[]): string | null {
  const name = toText(value, MAX_ASSIGNEE_LENGTH).replace(/\s*\([^)]*\)$/, "");
  if (!name || NOTHING.test(name)) return null;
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

/** Says the day once more, such as "by Friday", "until the fifteenth" or "25 Nov". */
const SAYS_THE_DAY = /^(by|on|until|till)\b|\d|\b(today|tomorrow|day|week|(mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const TIME_OF_DAY = /\b(early |late )?(morning|noon|afternoon|evening|night)\b/i;

/** The words of the meeting. If there is a date, only what it does not say. */
function readDueText(value: unknown, dueDate: Date | null): string | null {
  const text = toText(value, MAX_DUE_TEXT_LENGTH);
  if (!text || NOTHING.test(text)) return null;
  return dueDate && SAYS_THE_DAY.test(text) ? (text.match(TIME_OF_DAY)?.[0] ?? null) : text;
}
