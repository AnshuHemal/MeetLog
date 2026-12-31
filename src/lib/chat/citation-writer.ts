import { formatSecondsToTime } from "@/lib/time-utils";
import { findQuote } from "@/lib/chat/find-quote";
import { getSpeakerName, type ChatMeeting, type TranscriptLine } from "@/lib/chat/meetings";
import type { Citation } from "@/lib/chat/types";

const SNIPPET_LENGTH = 160;

/** What the AI writes: [M3 12:34 "words from that line"], several separated by ";", or just [M3]. */
const AI_SOURCE = /[ \t]?\[\s*M\d[^\]\n]{0,600}\]/g;
/** The start of a source whose end has not arrived yet. */
const UNFINISHED_SOURCE = /[ \t]?(\[\s*(M(\d[^\]\n]{0,600})?)?)?$/;
const SOURCE_PARTS = /"([^"]*)"|“([^”]*)”|M(\d+)|(?<![-–]\s*)\b(\d{1,2}(?::\d{2}){1,2})\b/g;

interface AiSource {
  meetingNumber: number;
  seconds: number | null;
  quote: string | null;
}

/**
 * Turns the sources the AI writes into [[1]], [[2]] while the answer arrives. The quoted words
 * are looked up in the real transcript, and only that decides which moment a source opens.
 */
export class CitationWriter {
  readonly citations: Citation[] = [];
  private unread = "";
  private readonly meetings: Map<number, ChatMeeting>;

  constructor(
    meetings: ChatMeeting[],
    private readonly transcripts: Map<string, TranscriptLine[]>,
    /** Leaves out sources without a moment. They say nothing to someone who has the meeting open. */
    private readonly onlyMoments: boolean,
  ) {
    this.meetings = new Map(meetings.map((meeting) => [meeting.number, meeting]));
  }

  /** Returns the text that is ready to be shown. */
  write(text: string): string {
    this.unread += text;
    const end = this.unread.length - (this.unread.match(UNFINISHED_SOURCE)?.[0].length ?? 0);
    const ready = this.unread.slice(0, end);
    this.unread = this.unread.slice(end);
    return this.replaceSources(ready);
  }

  /** The last text. A source that was never finished is left out. */
  end(): string {
    const rest = this.replaceSources(this.unread).replace(/[ \t]?\[\s*M\d[^\]\n]*$/, "");
    this.unread = "";
    return rest;
  }

  private replaceSources(text: string): string {
    return text.replace(AI_SOURCE, (source) => {
      const citations = parseSource(source).map((part) => this.findPlace(part)).filter((citation) => citation !== null);
      return [...new Set(citations.map((citation) => `[[${this.getNumber(citation)}]]`))].join("");
    });
  }

  private findPlace({ meetingNumber, seconds, quote }: AiSource): Citation | null {
    const meeting = this.meetings.get(meetingNumber);
    if (!meeting) return null;

    const lines = this.transcripts.get(meeting.id) ?? [];
    const index = quote ? findQuote(lines, quote, seconds) : null;
    if (index === null) return this.onlyMoments ? null : describe(meeting);

    const { speakerId } = lines[index];
    let snippet = "";
    for (let i = index; i < lines.length && lines[i].speakerId === speakerId && snippet.length < SNIPPET_LENGTH; i++) {
      snippet += `${snippet ? " " : ""}${lines[i].text.trim()}`;
    }
    return describe(meeting, lines[index], snippet);
  }

  private getNumber(citation: Citation): number {
    const isSame = (other: Citation) =>
      other.meetingId === citation.meetingId && other.timestampSeconds === citation.timestampSeconds;
    const index = this.citations.findIndex(isSame);
    return index >= 0 ? index + 1 : this.citations.push(citation);
  }
}

/** Reads [M3 12:34 "one", 15:10 "two"; M5 02:10 "three"] as three sources. */
function parseSource(source: string): AiSource[] {
  const sources: AiSource[] = [];
  for (const [, straightQuote, curlyQuote, number, time] of source.matchAll(SOURCE_PARTS)) {
    const quote = straightQuote ?? curlyQuote;
    const last = sources.at(-1);

    if (number !== undefined) sources.push({ meetingNumber: Number(number), seconds: null, quote: null });
    else if (!last) continue;
    else if (quote !== undefined) {
      if (last.quote === null) last.quote = quote;
      else sources.push({ ...last, seconds: null, quote });
    } else if (last.seconds === null && last.quote === null) last.seconds = toSeconds(time);
    else sources.push({ ...last, seconds: toSeconds(time), quote: null });
  }
  return sources;
}

function describe(meeting: ChatMeeting, line?: TranscriptLine, snippet = ""): Citation {
  return {
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    timestampSeconds: line ? Math.floor(line.startTime) : null,
    timestampFormatted: line ? formatSecondsToTime(line.startTime) : "",
    speakerName: line ? getSpeakerName(meeting, line.speakerId) : "",
    snippet: snippet.length > SNIPPET_LENGTH ? `${snippet.slice(0, SNIPPET_LENGTH).trimEnd()}…` : snippet,
  };
}

const toSeconds = (time: string) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
