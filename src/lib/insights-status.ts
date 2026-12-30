/**
 * A meeting opens as soon as its transcript is saved, while the summary and chapters are
 * still being written. This progress message marks that in-between state.
 */
export const INSIGHTS_PENDING_MESSAGE = "Transcript ready. Writing summary and chapters...";

/** After this, assume the server stopped midway and offer the manual button again. */
export const INSIGHTS_TIMEOUT_MS = 5 * 60_000;

export function areInsightsPending(meeting: {
  status: string;
  progressMessage: string | null;
  updatedAt: Date;
}): boolean {
  return (
    meeting.status === "COMPLETED" &&
    meeting.progressMessage === INSIGHTS_PENDING_MESSAGE &&
    Date.now() - meeting.updatedAt.getTime() < INSIGHTS_TIMEOUT_MS
  );
}
