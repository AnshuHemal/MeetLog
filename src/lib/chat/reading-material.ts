import { formatDurationHuman } from "@/lib/time-utils";
import {
  estimateTokens,
  getSpeakerName,
  includesWord,
  loadTranscripts,
  toBlocks,
  type ChatMeeting,
  type TranscriptLine,
} from "@/lib/chat/meetings";

/**
 * How much transcript one question may read, in tokens. More would use up a free Gemini key
 * after one or two questions per minute, and take longer to answer.
 *
 * Up to 120,000 (about 8 hours) everything is read, which saves the step of choosing meetings.
 * Beyond that, the chosen meetings get 80,000 (about 6 hours).
 */
const READ_ALL_LIMIT = 120_000;
const CHOSEN_LIMIT = 80_000;
/** For the summaries and tasks of the meetings that are not read. */
const SUMMARY_LIMIT = 20_000;
const MAX_SUMMARIES = 300;
const MAX_READ = 12;
/** For a meeting that does not fit anymore: only the parts with the important words. */
const PARTS_LIMIT = 5_000;

export interface ReadingMaterial {
  text: string;
  /** Transcripts the AI saw, for checking its sources. */
  transcripts: Map<string, TranscriptLine[]>;
  fullyRead: ChatMeeting[];
}

interface MaterialRequest {
  meetings: ChatMeeting[];
  /** The meetings to read, most useful first. */
  toRead: ChatMeeting[];
  words: string[];
  formatDate: (date: Date) => string;
}

export const canReadAll = (meetings: ChatMeeting[]) =>
  meetings.reduce((total, { tokens }) => total + tokens, 0) <= READ_ALL_LIMIT;

export async function gatherMaterial({ meetings, toRead, words, formatDate }: MaterialRequest): Promise<ReadingMaterial> {
  const isAll = toRead.length === meetings.length;
  const candidates = isAll ? toRead : toRead.slice(0, MAX_READ);
  const transcripts = await loadTranscripts(candidates.map(({ id }) => id));

  const fullyRead: ChatMeeting[] = [];
  const sections = new Map<string, string>();
  let room = isAll ? READ_ALL_LIMIT : CHOSEN_LIMIT;

  for (const meeting of candidates) {
    const blocks = toBlocks(meeting, transcripts.get(meeting.id) ?? []);
    const full = blocks.join("\n") || "(No speech was recognized.)";
    const isFirst = sections.size === 0;
    const text = estimateTokens(full) <= room ? full : pickParts(blocks, words, isFirst ? room : Math.min(room, PARTS_LIMIT));
    if (!text) continue;

    room -= estimateTokens(text);
    if (text === full) fullyRead.push(meeting);
    sections.set(meeting.id, `${text === full ? "FULL TRANSCRIPT" : "PARTS OF THE TRANSCRIPT (the rest was not read)"}\n${text}`);
  }

  const listed = meetings.filter(({ id }, index) => index < MAX_SUMMARIES || sections.has(id));
  const summaryLength = Math.min(1500, Math.max(200, Math.floor((SUMMARY_LIMIT * 4) / listed.length)));

  const texts = listed.map((meeting) => {
    const speakers = [...meeting.speakers.keys()].map((id) => getSpeakerName(meeting, id)).join(", ");
    const tasks = meeting.tasks
      .slice(0, 20)
      .map(({ text, assignee, dueDate, isDone }) => {
        const details = [assignee, dueDate && `due ${dueDate}`].filter(Boolean).join(", ");
        return `- [${isDone ? "done" : "open"}] ${text}${details && ` (${details})`}`;
      });
    const transcript = sections.get(meeting.id);

    return [
      `=== M${meeting.number}: "${meeting.title}" | ${formatDate(meeting.date)} | ${formatDurationHuman(meeting.durationSeconds)}${speakers ? ` | ${speakers}` : ""}${meeting.listeners.length > 0 ? ` | also there, without speaking: ${meeting.listeners.join(", ")}` : ""}`,
      !fullyRead.includes(meeting) && meeting.summary ? `SUMMARY\n${meeting.summary.slice(0, summaryLength)}` : "",
      tasks.length > 0 ? `TASKS\n${tasks.join("\n")}` : "",
      transcript ?? "TRANSCRIPT NOT READ",
    ].filter(Boolean).join("\n");
  });

  const unlisted = meetings.length - listed.length;
  if (unlisted > 0) texts.push(`(${unlisted} older meetings are not listed.)`);
  return { text: texts.join("\n\n"), transcripts, fullyRead };
}

/**
 * The blocks where the words were said, with a few blocks around them. Without a match, it
 * takes blocks spread evenly over the whole meeting.
 */
function pickParts(blocks: string[], words: string[], room: number): string {
  const scores = blocks.map((block) => words.filter((word) => includesWord(block, word)).length);
  const hits = scores.flatMap((score, index) => (score > 0 ? [index] : [])).sort((a, b) => scores[b] - scores[a]);
  const spread = Array.from({ length: 40 }, (_, index) => Math.floor((index * blocks.length) / 40));

  const picked = new Set<number>();
  let used = 0;
  for (const center of hits.length > 0 ? [...hits, ...spread] : spread) {
    for (let index = Math.max(0, center - 2); index <= Math.min(blocks.length - 1, center + 3); index++) {
      if (picked.has(index)) continue;
      used += estimateTokens(blocks[index]);
      if (used > room) return joinParts(blocks, picked);
      picked.add(index);
    }
  }
  return joinParts(blocks, picked);
}

function joinParts(blocks: string[], picked: Set<number>): string {
  const indexes = [...picked].sort((a, b) => a - b);
  return indexes.map((index, i) => (i > 0 && indexes[i - 1] !== index - 1 ? `[...]\n${blocks[index]}` : blocks[index])).join("\n");
}
