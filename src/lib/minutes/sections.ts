import type { Task } from "@/lib/tasks/types";
import type { MinutesPlace, MinutesPoint } from "./types";

export interface MinutesSectionInfo {
  place: MinutesPlace;
  title: string;
  /** What belongs here. */
  about: string;
}

/** In the order of the document. It follows the MoM format of the company. */
export const SECTIONS: MinutesSectionInfo[] = [
  { place: "SUMMARY", title: "Summary", about: "What everybody has to know, in two or three sentences" },
  { place: "AGENDA", title: "Purpose", about: "Why the meeting took place" },
  { place: "PROJECT", title: "Project", about: "What it belongs to" },
  { place: "STATUS", title: "Status update", about: "What is done, and what is missing" },
  { place: "CONCLUSION", title: "Key decisions", about: "What was decided or agreed" },
  { place: "DISCUSSED", title: "Topics", about: "Everything else that matters, under its own headings" },
  { place: "ACTION", title: "Action points", about: "What has to be done, by whom and when" },
  { place: "CHECKLIST", title: "Task checklist", about: "The results to tick off" },
  { place: "OPEN", title: "Open questions", about: "What is still not answered" },
  { place: "NOTE", title: "Important notes", about: "What fits nowhere else" },
];

/** Where a point can be moved to. The others say something about the whole meeting. */
export const MOVE_TARGETS = SECTIONS.filter(({ place }) => !["SUMMARY", "AGENDA", "PROJECT", "NOTE"].includes(place));

/** Points that nobody has put under a heading. Also those from before there were headings. */
export const NO_TOPIC = "Discussed points";

/** What only some sections have. */
export interface PointExtras {
  /** The heading in "Topics", and one below it. */
  topic: string | null;
  subtopic: string | null;
  /** One of several steps that follow each other, so the list has numbers. */
  isStep: boolean;
  /** In the checklist. */
  isDone: boolean;
}

export const NO_EXTRAS: PointExtras = { topic: null, subtopic: null, isStep: false, isDone: false };

/** A line of the MOM: a point of its own, or a task of the meeting. */
export interface MinutesItem extends PointExtras {
  id: string;
  place: MinutesPlace;
  text: string;
  ownerName: string | null;
  /** Only for work, such as "2027-01-05". */
  dueDate: string | null;
  /** Only for work, such as "Before V2". Next to the day, or instead of it. */
  dueText: string | null;
  saidAt: number | null;
  isFromAi: boolean;
}

export const toItems = (points: MinutesPoint[], tasks: Task[]): MinutesItem[] => [
  ...points.map(({ section, ...point }) => ({ ...point, place: section, dueDate: null, dueText: null })),
  ...tasks.map(({ id, taskDescription, assigneeName, dueDate, dueText, saidAt, isFromAi }) => ({
    ...NO_EXTRAS,
    id,
    place: "ACTION" as const,
    text: taskDescription,
    ownerName: assigneeName,
    dueDate,
    dueText,
    saidAt,
    isFromAi,
  })),
];

export const hasOwner = (place: MinutesPlace) => place === "OPEN" || place === "ACTION";
export const isWithoutOwner = ({ place, ownerName }: MinutesItem) => hasOwner(place) && !ownerName;

/** They sum up or repeat what stands elsewhere, so they have no single place in the recording. */
const WITHOUT_SOURCE: MinutesPlace[] = ["SUMMARY", "AGENDA", "PROJECT", "CHECKLIST"];
/** The AI could not show where this was said. */
export const isUnproven = ({ place, isFromAi, saidAt }: MinutesItem) => !WITHOUT_SOURCE.includes(place) && isFromAi && saidAt === null;

interface Subtopic<T> {
  name: string | null;
  isNumbered: boolean;
  items: T[];
}

export interface Topic<T> {
  name: string;
  subtopics: Subtopic<T>[];
}

const isSameName = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export const isInSameList = (a: Partial<PointExtras> & { place: MinutesPlace }, b: Partial<PointExtras> & { place: MinutesPlace }) =>
  a.place === b.place && isSameName(a.topic ?? null, b.topic ?? null) && isSameName(a.subtopic ?? null, b.subtopic ?? null);

/** The points below their headings, in the order in which each heading comes up first. */
export function groupByTopic<T extends Partial<PointExtras>>(items: T[]): Topic<T>[] {
  const topics: Topic<T>[] = [];
  for (const item of items) {
    const name = item.topic?.trim() || NO_TOPIC;
    let topic = topics.find((other) => isSameName(other.name, name));
    if (!topic) topics.push((topic = { name, subtopics: [] }));
    let subtopic = topic.subtopics.find((other) => isSameName(other.name, item.subtopic ?? null));
    if (!subtopic) topic.subtopics.push((subtopic = { name: item.subtopic?.trim() || null, isNumbered: item.isStep ?? false, items: [] }));
    subtopic.items.push(item);
  }
  // Points directly below the heading come before those with a heading of their own
  return topics.map((topic) => ({ ...topic, subtopics: topic.subtopics.toSorted((a, b) => Number(a.name !== null) - Number(b.name !== null)) }));
}

const LONGEST_LEAD = 90;
/** A full stop after these does not end a sentence. */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|approx|ca|no|nos|rs|mr|mrs|ms|dr|vs|st|inc|ltd|pvt|co|fig|min|max|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|[a-z])\.$/i;

export interface PointText {
  /** The words in bold at the beginning, such as "Box module done." or "Sales:". Empty when there are none. */
  lead: string;
  rest: string;
  /** Lines that begin with "- ". */
  details: string[];
}

/** Finds the lead of a point: its first sentence or label, when something follows. So nobody has to mark it. */
export function readPointText(text: string): PointText {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const details = lines.slice(1).filter((line) => /^[-•]\s+/.test(line)).map((line) => line.replace(/^[-•]\s+/, ""));
  const body = lines.filter((line, index) => line !== "" && (index === 0 || !/^[-•]\s+/.test(line))).join("\n");

  for (const { 0: mark, index } of body.matchAll(/[.:?!][)"”’]*(?=\s|$)/g)) {
    const end = index + mark.length;
    if (end > LONGEST_LEAD) break;
    const lead = body.slice(0, end);
    const rest = body.slice(end).trim();
    if (mark.startsWith(".") && ABBREVIATION.test(lead)) continue;
    const isLabel = mark.startsWith(":");
    if (!rest) return isLabel && details.length > 0 ? { lead, rest: "", details } : { lead: "", rest: body, details };
    return isLabel || /^[\p{Lu}\p{Lo}\p{N}"“‘'(]/u.test(rest) ? { lead, rest, details } : { lead: "", rest: body, details };
  }
  return { lead: "", rest: body, details };
}
