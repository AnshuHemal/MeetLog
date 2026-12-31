/** Shared by the server and the chat screen. */

export const MAX_QUESTION_LENGTH = 2000;

/** A place in a meeting that backs up part of an answer. */
export interface Citation {
  meetingId: string;
  meetingTitle: string;
  /** Null when the source is the meeting as a whole, such as its summary, or the moment was not found. */
  timestampSeconds: number | null;
  timestampFormatted: string;
  speakerName: string;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  /** Answers point to their sources with [[1]], [[2]] and so on, counted from the first citation. */
  text: string;
  citations: Citation[];
  createdAt: string;
}

/** What the server sends while it works on an answer, one JSON object per line. */
export type ChatEvent =
  | { type: "status"; text: string }
  | { type: "text"; text: string; citations: Citation[] }
  /** The connection to the AI broke halfway. The answer starts again from the beginning. */
  | { type: "restart" }
  | { type: "done"; question: ChatMessage; answer: ChatMessage }
  | { type: "error"; error: string };

export const CITATION_MARKER = /\[\[(\d+)\]\]/g;
