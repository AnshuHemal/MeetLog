import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { processTranscription } from "@/lib/transcription-processor";

/**
 * Serverless hosts stop a request after 300 seconds. Pages and routes that call
 * continueInBackground() export `maxDuration = 300`, and this leaves some time to finish up.
 */
const TIME_BUDGET_MS = 270_000;

/** A new one for every start, so that a server which still works on an earlier start notices it and stops. */
export const createTranscriptionJobId = (meetingId: string) => `gemini_${meetingId}_${Date.now()}`;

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
    select: { status: true, transcriptionJobId: true, nextRetryAt: true },
  });
  if (meeting?.status !== "TRANSCRIBING" || !meeting.transcriptionJobId) return null;

  const waitMs = (meeting.nextRetryAt?.getTime() ?? 0) - Date.now();
  if (waitMs > 0) return waitMs;

  await processTranscription(meetingId);
  return 0;
}
