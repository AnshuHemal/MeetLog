import type { Prisma } from "@/generated/prisma/client";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { loadMemberFinder } from "@/lib/tasks/members";

export interface NamedSpeaker {
  speakerId: string;
  name: string;
  /** Left alone when it is missing. */
  company?: string | null;
}

/** "SPEAKER_01" as the AI wrote it for a long time, and "Speaker 1" as people see it. */
const PLACEHOLDER = /(?<![a-z0-9])speaker([_ ])0*(\d+)(?!\d)/gi;

const getNumber = (text: string) => Number(text.match(/\d+/)?.[0] ?? NaN);

/**
 * Returns a function that puts new names into a text. It only touches placeholders: replacing a
 * real name could hit an ordinary word, such as "mark".
 */
export function createNameFiller(speakers: { speakerId: string; oldName: string; newName: string; isMerged?: boolean }[]): (text: string) => string {
  const byId = new Map<number, string>();
  const byName = new Map<number, string>();
  const idNumbers = speakers.map(({ speakerId }) => getNumber(speakerId));

  speakers.forEach(({ oldName, newName, isMerged }, index) => {
    if (isDefaultSpeakerName(newName) && !isMerged) return; // Once "Speaker 9" is part of "Speaker 4", nobody has the old number
    byId.set(idNumbers[index], newName);
    if (!isDefaultSpeakerName(oldName)) return;
    // "Speaker 2" can be the name of SPEAKER_01. Then it is not clear who was meant.
    const number = getNumber(oldName);
    if (number === idNumbers[index] || !idNumbers.includes(number)) byName.set(number, newName);
  });

  return (text) =>
    text.replace(PLACEHOLDER, (placeholder, separator: string, number: string) => (separator === "_" ? byId : byName).get(Number(number)) ?? placeholder);
}

/**
 * Names speakers, and carries the names on to the tasks, the summary, the chapters and the MOM.
 * `merges` are voices of the same person, see readMerges: their lines go to the one who stays.
 */
export async function renameSpeakers(tx: Prisma.TransactionClient, meetingId: string, changes: NamedSpeaker[], merges: Map<string, string> = new Map()): Promise<void> {
  const meeting = await tx.meeting.findUniqueOrThrow({
    where: { id: meetingId },
    select: { workspaceId: true, summaryMarkdown: true, chaptersJson: true, speakerLabels: true, actionItems: true, minutes: { select: { points: true } } },
  });
  const newNames = new Map(changes.map(({ speakerId, name }) => [speakerId, name]));
  const oldNames = new Map(meeting.speakerLabels.map(({ speakerId, displayName }) => [speakerId, displayName]));
  const speakers = meeting.speakerLabels.map(({ speakerId, displayName }) => {
    const personId = merges.get(speakerId) ?? speakerId;
    return { speakerId, oldName: displayName, newName: newNames.get(personId) ?? oldNames.get(personId) ?? displayName, isMerged: personId !== speakerId };
  });

  for (const { speakerId, name, company } of changes) {
    const label = meeting.speakerLabels.find((existing) => existing.speakerId === speakerId);
    if (!label) await tx.speakerLabel.create({ data: { meetingId, speakerId, displayName: name, company } });
    else if (label.displayName !== name || (company !== undefined && label.company !== company)) {
      await tx.speakerLabel.update({ where: { id: label.id }, data: { displayName: name, company } });
    }
  }

  if (merges.size > 0) {
    const gone = [...merges.keys()];
    for (const into of new Set(merges.values())) {
      await tx.transcriptSegment.updateMany({ where: { meetingId, speakerId: { in: gone.filter((speakerId) => merges.get(speakerId) === into) } }, data: { speakerId: into } });
    }
    await tx.speakerLabel.deleteMany({ where: { meetingId, speakerId: { in: gone } } });
    await tx.meeting.update({ where: { id: meetingId }, data: { numSpeakers: await tx.speakerLabel.count({ where: { meetingId } }) } });
  }

  const fill = createNameFiller(speakers);
  const summaryMarkdown = meeting.summaryMarkdown && fill(meeting.summaryMarkdown);
  const chaptersJson = fillChapters(meeting.chaptersJson, fill);
  if (summaryMarkdown !== meeting.summaryMarkdown || chaptersJson !== meeting.chaptersJson) {
    await tx.meeting.update({ where: { id: meetingId }, data: { summaryMarkdown, chaptersJson } });
  }

  const renamed = new Map(speakers.filter(({ oldName, newName }) => oldName !== newName).map(({ oldName, newName }) => [oldName.toLowerCase(), newName]));
  for (const { newName } of speakers) renamed.delete(newName.toLowerCase()); // Somebody is still called that
  const fillName = (name: string | null) => name && (renamed.get(name.toLowerCase()) ?? fill(name));
  const findMember = await loadMemberFinder(tx, { id: meeting.workspaceId });
  for (const { id, assigneeName, taskDescription } of meeting.actionItems) {
    const newName = fillName(assigneeName);
    const data = { assigneeName: newName, taskDescription: fill(taskDescription), ...(newName !== assigneeName && { assigneeMemberId: findMember(newName) }) };
    if (newName !== assigneeName || data.taskDescription !== taskDescription) await tx.actionItem.update({ where: { id }, data });
  }
  for (const { id, ownerName, text } of meeting.minutes?.points ?? []) {
    const data = { ownerName: fillName(ownerName), text: fill(text) };
    if (data.ownerName !== ownerName || data.text !== text) await tx.minutesPoint.update({ where: { id }, data });
  }
}

/** Changed as data, because a name with a quotation mark would break the JSON. */
function fillChapters(json: string | null, fill: (text: string) => string): string | null {
  if (!json) return json;
  try {
    const chapters = JSON.parse(json) as { title?: string; summary?: string }[];
    const filled = chapters.map((chapter) => ({ ...chapter, title: fill(chapter.title ?? ""), summary: fill(chapter.summary ?? "") }));
    return JSON.stringify(filled) === JSON.stringify(chapters) ? json : JSON.stringify(filled);
  } catch {
    return json;
  }
}
