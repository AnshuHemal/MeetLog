import { formatMeetingDay, formatMeetingTime } from "@/lib/meeting-details/format";
import { getAttendees, type MeetingDetails } from "@/lib/meeting-details/types";
import { formatDurationHuman } from "@/lib/time-utils";
import { escapeHtml } from "./html";

/** Exported documents are in English. */
const LOCALE = "en-US";

type Fact = [label: string, value: string];

/** The top of an exported document. Without a known date it says so, instead of showing another one. */
function getFacts(details: MeetingDetails, durationSeconds: number): Fact[] {
  const { heldAt, uploadedAt } = details;
  const attendees = getAttendees(details).map(({ name, company }) => (company ? `${name} (${company})` : name));
  return [
    heldAt ? ["Date", formatMeetingDay(heldAt, LOCALE)] : ["Uploaded", formatMeetingDay(uploadedAt, LOCALE)],
    ...(heldAt ? [["Time", formatMeetingTime(heldAt, durationSeconds, LOCALE)] satisfies Fact] : []),
    ["Duration", formatDurationHuman(durationSeconds)],
    ...(attendees.length > 0 ? [["Attendees", attendees.join(", ")] satisfies Fact] : []),
  ];
}

export function buildFactsMarkdown(details: MeetingDetails, durationSeconds: number): string {
  return getFacts(details, durationSeconds)
    .map(([label, value]) => `> **${label}:** ${value}  \n`)
    .join("");
}

export function buildFactsHtml(details: MeetingDetails, durationSeconds: number): string {
  const rows = getFacts(details, durationSeconds).map(
    ([label, value]) => `
            <tr>
              <td style="padding: 3px 16px 3px 0; width: 90px; vertical-align: top;"><strong>${label}:</strong></td>
              <td style="padding: 3px 0; vertical-align: top;">${escapeHtml(value)}</td>
            </tr>`,
  );
  return `<table style="width: 100%; border-collapse: collapse; font-size: 9.5pt; color: #334155; font-family: 'Poppins', sans-serif;">${rows.join("")}
          </table>`;
}
