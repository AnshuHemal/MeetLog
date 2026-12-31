/**
 * Dates of meetings in the time zone of the reader. `locale` is for documents, which are in English,
 * and `timeZone` for those that must say the same to everybody.
 */

export function formatMeetingDay(heldAt: string, locale?: string, timeZone?: string): string {
  return new Date(heldAt).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone });
}

/** "10:00 – 10:45 AM" */
export function formatMeetingTime(heldAt: string, durationSeconds: number, locale?: string, timeZone?: string): string {
  const start = new Date(heldAt);
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone });
  return durationSeconds >= 60 ? time.formatRange(start, new Date(start.getTime() + durationSeconds * 1000)) : time.format(start);
}

/** The value of an <input type="datetime-local">, which has no time zone. */
export function toLocalInput(date: Date | string): string {
  const day = new Date(date);
  return new Date(day.getTime() - day.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Null when the field is empty. */
export function fromLocalInput(value: string): string | null {
  const day = new Date(value);
  return Number.isNaN(day.getTime()) ? null : day.toISOString();
}
