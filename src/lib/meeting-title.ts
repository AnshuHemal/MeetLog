export const MAX_MEETING_TITLE_LENGTH = 150;

/** One line without extra spaces. Null when nothing is left. */
export function cleanMeetingTitle(title: unknown): string | null {
  if (typeof title !== "string") return null;
  return title.replace(/\s+/g, " ").trim().slice(0, MAX_MEETING_TITLE_LENGTH).trim() || null;
}
