import { prisma } from "@/lib/prisma";
import { cancelMeetingJob } from "@/lib/cancellation-manager";

/**
 * Makes sure only one server works on a meeting at a time. Serverless hosts run several copies
 * of the app, and each status request may reach a different one.
 *
 * `nextRetryAt` means "nobody may start before this moment". Whoever works on a meeting keeps
 * moving it ahead. If that server stops, the time passes and another one can take over.
 */
const LEASE_MS = 90_000;
const RENEW_EVERY_MS = 30_000;

export interface ProcessingLease {
  /** False once the meeting was cancelled, deleted, or restarted with a new job. */
  isCurrent: () => Promise<boolean>;
  stopRenewing: () => void;
}

/** Returns null when the meeting is already being worked on, or must wait for its retry time. */
export async function takeProcessingLease(meetingId: string, jobId: string): Promise<ProcessingLease | null> {
  const thisJob = { id: meetingId, status: "TRANSCRIBING" as const, transcriptionJobId: jobId };
  const leaseEnd = () => new Date(Date.now() + LEASE_MS);

  const taken = await prisma.meeting.updateMany({
    where: { ...thisJob, OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }] },
    data: { nextRetryAt: leaseEnd() },
  });
  if (taken.count === 0) return null;

  const timer = setInterval(async () => {
    const renewed = await prisma.meeting.updateMany({ where: thisJob, data: { nextRetryAt: leaseEnd() } }).catch(() => null);
    // Cancelled on another server: stop the requests that are still running here.
    if (renewed?.count === 0) {
      clearInterval(timer);
      cancelMeetingJob(meetingId);
    }
  }, RENEW_EVERY_MS);

  return {
    isCurrent: async () => (await prisma.meeting.count({ where: thisJob })) > 0,
    stopRenewing: () => clearInterval(timer),
  };
}
