import { isDefaultSpeakerName } from "@/lib/speaker-id";

export const MAX_PERSON_LENGTH = 80;
export const MAX_OTHERS = 100;
export const MAX_MODE_LENGTH = 40;
/** To choose from. Anything else can be typed in. */
export const MODES = ["Phone", "Online call", "In person"];

export interface Person {
  name: string;
  company: string | null;
}

export interface Speaker extends Person {
  speakerId: string;
}

/** Somebody the workspace already knows. */
export interface KnownPerson extends Person {
  isMember: boolean;
}

/** A moment at which somebody can be heard well. */
export interface VoiceSample {
  seconds: number;
  text: string;
  /** How many lines of the transcript are theirs. */
  lines: number;
}

/** What the AI heard. Somebody still has to say that it is right. */
export interface NameSuggestion {
  speakerId: string;
  name: string;
  /** The line in which the name was said. */
  seconds: number;
  time: string;
  text: string;
}

/** What a protocol says at the top: when it was and who was there. */
export interface MeetingDetails {
  /** The start, as an ISO date. Null while nobody has said so. */
  heldAt: string | null;
  /** How people met, such as "Phone". Null while nobody has said so. */
  mode: string | null;
  uploadedAt: string;
  /** Everybody who can be heard. Those nobody has named yet are called "Speaker 1". */
  speakers: Speaker[];
  /** Everybody who was there without speaking. */
  others: Person[];
}

/** Everybody with a name, once each. The recording can take one person for two speakers. */
export function getAttendees({ speakers, others }: Pick<MeetingDetails, "speakers" | "others">): Person[] {
  const people = new Map<string, Person>();
  for (const { name, company } of [...speakers.filter((speaker) => !isDefaultSpeakerName(speaker.name)), ...others]) {
    const key = name.toLowerCase();
    people.set(key, { name: people.get(key)?.name ?? name, company: people.get(key)?.company ?? company });
  }
  return [...people.values()];
}
