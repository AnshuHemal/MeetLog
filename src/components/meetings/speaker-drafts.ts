import type { SpeakerMerge } from "@/lib/meeting-details/merge";
import type { Speaker, VoiceSample } from "@/lib/meeting-details/types";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { toPerson, type PersonDraft } from "./person-line";

/** A voice in the form, before it is saved. */
export interface SpeakerDraft extends PersonDraft {
  speakerId: string;
  /** What they are called so far, such as "Speaker 3". */
  oldName: string;
  /** The speaker who is the same person, and who stays. */
  into: string | null;
  /** So little was heard that it is most likely somebody else of the list. */
  isBrief: boolean;
}

const BRIEF_LINES = 2;
/** Fewer are quickly looked through without a list of their own. */
const MIN_BRIEF_SPEAKERS = 3;

export function toDrafts(speakers: Speaker[], samples: Record<string, VoiceSample>): SpeakerDraft[] {
  const drafts = speakers.map(({ speakerId, name, company }) => {
    const isUnnamed = isDefaultSpeakerName(name);
    return { speakerId, oldName: name, name: isUnnamed ? "" : name, company: company ?? "", into: null, isBrief: isUnnamed && (samples[speakerId]?.lines ?? 0) <= BRIEF_LINES };
  });
  const brief = drafts.filter(({ isBrief }) => isBrief).length;
  return brief >= MIN_BRIEF_SPEAKERS && brief < drafts.length ? drafts : drafts.map((draft) => ({ ...draft, isBrief: false }));
}

export const getDisplayName = ({ name, oldName }: SpeakerDraft) => name.trim() || oldName;

/** Puts a voice, and those that are already part of it, into another one. That one takes over a name it does not have. */
export function mergeDrafts(drafts: SpeakerDraft[], speakerId: string, into: string): SpeakerDraft[] {
  const from = drafts.find((draft) => draft.speakerId === speakerId);
  if (!from || speakerId === into) return drafts;
  return drafts.map((draft) => {
    if (draft.speakerId === speakerId || draft.into === speakerId) return { ...draft, into };
    if (draft.speakerId !== into) return draft;
    const hasName = draft.name.trim() !== "";
    return { ...draft, name: hasName ? draft.name : from.name, company: draft.company || (hasName ? "" : from.company) };
  });
}

/** Gives a voice the name that was suggested. One that was hardly heard goes straight to the person who already has it. */
export function nameDraft(drafts: SpeakerDraft[], named: SpeakerDraft): SpeakerDraft[] {
  const person = drafts.find(({ speakerId, into, isBrief, name }) => speakerId !== named.speakerId && !into && !isBrief && name.trim().toLowerCase() === named.name.toLowerCase());
  if (named.isBrief && person) return mergeDrafts(drafts, named.speakerId, person.speakerId);
  return drafts.map((draft) => (draft.speakerId === named.speakerId ? { ...named, isBrief: false } : draft));
}

/** Somebody further up with the same name. Most likely the recording took one person for two. */
export function findNamesake(drafts: SpeakerDraft[], draft: SpeakerDraft): SpeakerDraft | undefined {
  const name = draft.name.trim().toLowerCase();
  const before = drafts.slice(0, drafts.indexOf(draft));
  return name ? before.find((other) => !other.into && other.name.trim().toLowerCase() === name) : undefined;
}

export const toSpeakers = (drafts: SpeakerDraft[]): Speaker[] => drafts.filter(({ into }) => !into).map((draft) => ({ ...toPerson(draft), speakerId: draft.speakerId }));

export const toMerges = (drafts: SpeakerDraft[]): SpeakerMerge[] => drafts.flatMap(({ speakerId, into }) => (into ? [{ speakerId, into }] : []));
