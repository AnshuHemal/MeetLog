import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { takeProcessingLease } from "@/lib/processing-lease";
import { getSarvamJobStatus, startSarvamTranscriptionJob } from "@/lib/sarvam";
import { markAsFailed, processCompletedTranscription } from "@/lib/transcription-processor";

/**
 * Serverless hosts stop a request after 300 seconds. Pages and routes that call
 * continueInBackground() export `maxDuration = 300`, and this leaves some time to finish up.
 */
const TIME_BUDGET_MS = 270_000;
const SARVAM_CHECK_EVERY_MS = 10_000;
const MAX_SARVAM_RESTARTS = 3;

/**
 * Works on a transcription after the response has been sent, so it goes on when the person
 * closes the app or locks their phone. Safe to call often: a meeting that another server is
 * working on is left alone.
 */
export function continueInBackground(meetingId: string): void {
  after(() =>
    runTranscription(meetingId).catch((error) => {
      console.error(`[TRANSCRIPTION RUNNER] ${meetingId}: ${error.message}`);
    })
  );
}

async function runTranscription(meetingId: string): Promise<void> {
  const stopAt = Date.now() + TIME_BUDGET_MS;

  for (;;) {
    const waitMs = await takeNextStep(meetingId);
    if (waitMs === null || Date.now() + waitMs > stopAt) return;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

/** Returns how long to wait before the next step, or null when there is nothing left to do. */
async function takeNextStep(meetingId: string): Promise<number | null> {
  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: { status: true, sarvamJobId: true, nextRetryAt: true },
  });
  if (meeting?.status !== "TRANSCRIBING" || !meeting.sarvamJobId) return null;

  const waitMs = (meeting.nextRetryAt?.getTime() ?? 0) - Date.now();
  if (waitMs > 0) return waitMs;

  if (!meeting.sarvamJobId.startsWith("gemini_")) {
    const job = await getSarvamJobStatus(meeting.sarvamJobId).catch(() => null);
    if (job?.job_state === "Failed") {
      await restartOrFailSarvamJob(meetingId, job.error_message || "Sarvam job failed");
      return SARVAM_CHECK_EVERY_MS;
    }
    if (job?.job_state !== "Completed") return SARVAM_CHECK_EVERY_MS;
  }

  await processCompletedTranscription(meetingId);
  return 0;
}

/** Tries a failed Sarvam job again with the next key in the pool. Gives up after a few times. */
export async function restartOrFailSarvamJob(meetingId: string, errorMessage: string): Promise<"restarted" | "failed" | "busy"> {
  const meeting = await prisma.meeting.findUnique({ where: { id: meetingId } });
  if (!meeting?.sarvamJobId) return "busy";

  const lease = await takeProcessingLease(meetingId, meeting.sarvamJobId);
  if (!lease) return "busy";

  try {
    if (meeting.retryCount >= MAX_SARVAM_RESTARTS) throw new Error("No restarts left");
    const sarvamJobId = await startSarvamTranscriptionJob(meeting.audioUrl, meeting.languageCode, meeting.numSpeakers ?? undefined);
    await prisma.meeting.update({
      where: { id: meetingId },
      data: {
        sarvamJobId,
        retryCount: meeting.retryCount + 1,
        lastError: null,
        nextRetryAt: null,
        progressMessage: "API key exhausted. Rotated to next key in pool and resumed transcription...",
      },
    });
    return "restarted";
  } catch (error) {
    console.error(`[TRANSCRIPTION RUNNER] Could not restart ${meetingId}:`, error instanceof Error ? error.message : error);
    await markAsFailed(meetingId, errorMessage);
    return "failed";
  } finally {
    lease.stopRenewing();
  }
}
