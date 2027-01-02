import type { Meeting, MeetingAttendee, SpeakerLabel } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { MAX_MODE_LENGTH, MAX_OTHERS, MAX_PERSON_LENGTH, type KnownPerson, type MeetingDetails, type Person, type VoiceSample } from "./types";

export const HELD_AT_ERROR = "Please check the date. A meeting with a recording cannot be in the future.";

const ONE_DAY_MS = 86_400_000;
const EARLIEST = Date.UTC(2000, 0, 1);

type DetailsRow = Pick<Meeting, "heldAt" | "mode" | "createdAt"> & {
  speakerLabels: Pick<SpeakerLabel, "speakerId" | "displayName" | "company">[];
  otherAttendees: Pick<MeetingAttendee, "name" | "company" | "position">[];
};

/** To load a meeting with everything that toMeetingDetails needs. */
export const detailsInclude = { speakerLabels: true, otherAttendees: { orderBy: { position: "asc" } } } as const;

export function toMeetingDetails({ heldAt, mode, createdAt, speakerLabels, otherAttendees }: DetailsRow): MeetingDetails {
  return {
    heldAt: heldAt?.toISOString() ?? null,
    mode,
    uploadedAt: createdAt.toISOString(),
    speakers: speakerLabels
      .map(({ speakerId, displayName, company }) => ({ speakerId, name: displayName, company }))
      .sort((a, b) => a.speakerId.localeCompare(b.speakerId, undefined, { numeric: true })),
    others: otherAttendees.map(({ name, company }) => ({ name, company })),
  };
}

export const readMode = (value: unknown): string | null => cleanName(value).slice(0, MAX_MODE_LENGTH) || null;

export const cleanName = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_PERSON_LENGTH) : "";

/** Undefined when it is not a date a meeting can have. Null means that nobody knows it. */
export function readHeldAt(value: unknown): Date | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "string" ? new Date(value) : new Date(NaN);
  const time = date.getTime();
  return time >= EARLIEST && time <= Date.now() + ONE_DAY_MS ? date : undefined;
}

/** Leaves out lines without a name and people who are already there. */
export function readOthers(value: unknown, speakerNames: string[]): Person[] {
  const known = new Set(speakerNames.map((name) => name.toLowerCase()));
  const others: Person[] = [];
  for (const entry of Array.isArray(value) ? value.slice(0, MAX_OTHERS) : []) {
    const name = cleanName(entry?.name);
    if (!name || known.has(name.toLowerCase())) continue;
    known.add(name.toLowerCase());
    others.push({ name, company: cleanName(entry?.company) || null });
  }
  return others;
}

/** The longest line of everybody, to recognize a voice by. */
export async function loadVoiceSamples(meetingId: string): Promise<Record<string, VoiceSample>> {
  const samples = await prisma.$queryRaw<({ speakerId: string } & VoiceSample)[]>`
    SELECT DISTINCT ON ("speakerId") "speakerId", "startTime" AS seconds, text, (COUNT(*) OVER (PARTITION BY "speakerId"))::int AS lines
    FROM transcript_segments WHERE "meetingId" = ${meetingId}
    ORDER BY "speakerId", LENGTH(text) DESC, index`;
  return Object.fromEntries(samples.map(({ speakerId, ...sample }) => [speakerId, sample]));
}

/** Turns speaker IDs into the names the AI should read and write. */
export async function loadSpeakerNames(meetingId: string): Promise<(speakerId: string) => string> {
  const labels = await prisma.speakerLabel.findMany({ where: { meetingId }, select: { speakerId: true, displayName: true } });
  const names = new Map(labels.map(({ speakerId, displayName }) => [speakerId, displayName]));
  return (speakerId) => names.get(speakerId) ?? speakerId;
}

/** Everybody the workspace already knows. Its members come first, then the most frequent. */
export async function loadKnownPeople(workspaceId: string): Promise<KnownPerson[]> {
  const inWorkspace = { meeting: { workspaceId } };
  const [speakers, others, members] = await Promise.all([
    prisma.speakerLabel.groupBy({ by: ["displayName", "company"], where: inWorkspace, _count: true }),
    prisma.meetingAttendee.groupBy({ by: ["name", "company"], where: inWorkspace, _count: true }),
    prisma.workspaceMember.findMany({ where: { workspaceId }, select: { user: { select: { name: true } } } }),
  ]);

  const people = new Map<string, KnownPerson & { count: number }>();
  const add = (name: string, company: string | null, count: number, isMember = false) => {
    if (isDefaultSpeakerName(name)) return;
    const known = people.get(name.toLowerCase());
    people.set(name.toLowerCase(), { name: known?.name ?? name, company: known?.company ?? company, count: (known?.count ?? 0) + count, isMember: known?.isMember || isMember });
  };
  for (const { user } of members) add(user.name, null, 0, true); // First, because tasks are linked by the exact name of a member
  for (const { displayName, company, _count } of speakers) add(displayName, company, _count);
  for (const { name, company, _count } of others) add(name, company, _count);
  return [...people.values()]
    .sort((a, b) => Number(b.isMember) - Number(a.isMember) || b.count - a.count || a.name.localeCompare(b.name))
    .map(({ name, company, isMember }) => ({ name, company, isMember }));
}
