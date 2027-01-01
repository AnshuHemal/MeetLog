import { prisma } from "@/lib/prisma";
import { countReadyKeys } from "@/lib/api-keys";
import { loadWords } from "@/lib/dictionary/server";
import { transcribeMeetingWithGemini } from "@/lib/gemini-transcribe";
import type { TranscriptEntry } from "@/lib/transcript-stitcher";
import { PermanentError } from "@/lib/transcription-errors";
import { loadSpeakerNames } from "@/lib/meeting-details/server";
import { replaceTasksOfSummary } from "@/lib/tasks/server";
import { generateMeetingInsights, generateMeetingChapters } from "@/lib/gemini";
import { collectUniqueSpeakerIds, normalizeSpeakerId } from "@/lib/speaker-id";
import { notifyMeetingFailed } from "@/lib/dead-letter";
import { addMeetingLog } from "@/lib/pipeline-logger";
import { INSIGHTS_PENDING_MESSAGE } from "@/lib/insights-status";
import { takeProcessingLease } from "@/lib/processing-lease";
import { notifyTranscriptFailed, notifyTranscriptReady } from "@/lib/push/transcript-alerts";

const MAX_RETRIES = 8;

const BACKOFF_DELAYS = [
  5_000,
  10_000,
  15_000,
  20_000,
  30_000,
  45_000,
  60_000,
  90_000,
];

function log(msg: string) {
  console.log(`[TRANSCRIPTION] ${msg}`);
}

async function updateProgressMessage(meetingId: string, message: string) {
  log(`[Progress Update] ${message}`);
  addMeetingLog(meetingId, "info", "PIPELINE", message);
  try {
    await prisma.meeting.update({
      where: { id: meetingId },
      data: { progressMessage: message },
    });
  } catch (err: any) {
    console.error(`Failed to update progress message: ${err.message}`);
  }
}

export async function processTranscription(meetingId: string) {
  log(`Processing transcription for meeting: ${meetingId}`);
  addMeetingLog(meetingId, "info", "PIPELINE", `Beginning transcription processing pipeline for meeting ${meetingId}...`);

  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
  });

  if (!meeting) {
    log(`Meeting ${meetingId} not found. Aborting.`);
    return;
  }

  if (meeting.status !== "TRANSCRIBING") {
    log(`Meeting ${meetingId} is already "${meeting.status}". Skipping.`);
    return;
  }

  if (!meeting.transcriptionJobId) {
    log(`Meeting ${meetingId} has no transcription jobId. Marking as FAILED.`);
    await markAsFailed(meetingId, "No transcription job ID found for this meeting.");
    return;
  }

  const lease = await takeProcessingLease(meetingId, meeting.transcriptionJobId);
  if (!lease) {
    log(`Meeting ${meetingId} is already being processed, or waits for its retry time. Skipping.`);
    return;
  }

  try {
    await updateProgressMessage(meetingId, "Initializing transcription processing pipeline...");

    const words = await loadWords(meeting.workspaceId);
    const transcript = await transcribeMeetingWithGemini(meeting.id, meeting.audioUrl, {
      numSpeakers: meeting.numSpeakers ?? undefined,
      dictionary: words.map(({ text }) => text),
    });

    if (transcript === null) {
      addMeetingLog(meetingId, "warning", "CANCELLATION", "Transcription stopped because it was cancelled.");
      return;
    }
    if (transcript.entries.length === 0) {
      await markAsFailed(meetingId, "No speech was detected in this recording.");
      return;
    }

    const entries = transcript.entries
      .map((entry) => ({ ...entry, speaker_id: normalizeSpeakerId(entry.speaker_id) }))
      .sort((a, b) => a.start_time_seconds - b.start_time_seconds);

    addMeetingLog(meetingId, "success", "TRANSCRIPT", `Total transcript entries: ${entries.length}`);

    // The user may have cancelled, or started over, while this was running
    if (!(await lease.isCurrent())) {
      log(`Meeting ${meetingId} was cancelled or restarted. Discarding this result.`);
      addMeetingLog(meetingId, "warning", "CANCELLATION", "Transcription results discarded due to user cancellation.");
      return;
    }

    await updateProgressMessage(meetingId, "Formatting and saving transcript entries to database...");
    addMeetingLog(meetingId, "storage", "DATABASE", `Writing ${entries.length} transcript segments and speaker labels to database...`);
    await writeTranscriptSegments(meetingId, entries, transcript.knowsSpeakers);

    const endSeconds = Math.max(...entries.map((entry) => entry.end_time_seconds));

    // Open the meeting now. The summary and chapters are filled in while the user reads.
    await prisma.meeting.update({
      where: { id: meetingId },
      data: {
        status: "COMPLETED",
        durationSeconds: endSeconds > 0 ? Math.round(endSeconds) : meeting.durationSeconds,
        retryCount: 0,
        lastError: null,
        nextRetryAt: null,
        progressMessage: INSIGHTS_PENDING_MESSAGE,
      },
    });
    log(`Meeting ${meetingId} transcript is ready. (Duration: ${endSeconds}s)`);

    lease.stopRenewing();
    await Promise.all([
      notifyTranscriptReady(meetingId),
      generateAIInsights(meetingId, entries, endSeconds),
    ]);
  } catch (error: any) {
    log(`ERROR processing meeting ${meetingId}: ${error.message}`);
    lease.stopRenewing();
    if (!(await lease.isCurrent())) return;

    if (error instanceof PermanentError) {
      await markAsFailed(meetingId, error.message);
      return;
    }

    const currentRetryCount = meeting.retryCount ?? 0;
    const nextRetry = currentRetryCount + 1;

    if (nextRetry < MAX_RETRIES) {
      const delayMs = BACKOFF_DELAYS[currentRetryCount] ?? BACKOFF_DELAYS[BACKOFF_DELAYS.length - 1];
      const nextRetryAt = new Date(Date.now() + delayMs);

      await prisma.meeting.update({
        where: { id: meetingId },
        data: {
          retryCount: nextRetry,
          lastError: error.message,
          nextRetryAt,
          progressMessage: `Something went wrong. Waiting to try again (${nextRetry}/${MAX_RETRIES})...`,
        },
      });

      log(
        `Scheduled retry ${nextRetry}/${MAX_RETRIES} for meeting ${meetingId} at ${nextRetryAt.toISOString()} (delay: ${delayMs / 1000}s)`,
      );
    } else {
      await markAsFailed(meetingId, error.message);
    }
  } finally {
    lease.stopRenewing();
  }
}

async function writeTranscriptSegments(meetingId: string, rawEntries: TranscriptEntry[], knowsSpeakers: boolean) {
  const meetingMeta = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: { numSpeakers: true },
  });

  const { consolidateSpeakerDiarization } = await import("./speaker-id");
  const entries = knowsSpeakers ? rawEntries : consolidateSpeakerDiarization(rawEntries, meetingMeta?.numSpeakers ?? undefined);
  const uniqueSpeakers = collectUniqueSpeakerIds(entries);

  await prisma.$transaction(
    async (tx) => {
      try {
        await tx.meeting.update({
          where: { id: meetingId },
          data: {
            numSpeakers: uniqueSpeakers.length,
          },
        });
      } catch {
        // ignore
      }

      await tx.transcriptSegment.deleteMany({
        where: { meetingId },
      });

      const segmentsData = entries.map((entry, index) => ({
        meetingId,
        speakerId: normalizeSpeakerId(entry.speaker_id),
        startTime: entry.start_time_seconds,
        endTime: entry.end_time_seconds,
        text: entry.transcript,
        index,
      }));

      // Insert segments in 500-item chunks for optimal database throughput
      const CHUNK_SIZE = 500;
      for (let i = 0; i < segmentsData.length; i += CHUNK_SIZE) {
        const chunk = segmentsData.slice(i, i + CHUNK_SIZE);
        await tx.transcriptSegment.createMany({
          data: chunk,
        });
      }

      // Fetch all existing labels in 1 query
      const existingLabels = await tx.speakerLabel.findMany({
        where: { meetingId },
        select: { speakerId: true },
      });
      const existingSet = new Set(existingLabels.map((l) => l.speakerId));

      const newSpeakerLabels = uniqueSpeakers
        .filter((speakerId) => !existingSet.has(speakerId))
        .map((speakerId, index) => {
          return {
            meetingId,
            speakerId,
            displayName: `Speaker ${index + 1}`,
          };
        });

      if (newSpeakerLabels.length > 0) {
        await tx.speakerLabel.createMany({
          data: newSpeakerLabels,
        });
      }
    },
    {
      timeout: 30000,
      maxWait: 10000,
    }
  );

  log(`Successfully wrote ${entries.length} segments and speaker labels to database.`);
}

const SUMMARY_SKIPPED_NOTE =
  "> **Note**: The transcript is complete and saved, but the AI was too busy to write a summary. Please try again in a few minutes with 'Generate AI Summary'.";

/**
 * Writes the summary, action items and chapters. The transcript is already saved and
 * visible by now, so problems here are logged and never fail the meeting.
 */
async function generateAIInsights(
  meetingId: string,
  entries: TranscriptEntry[],
  durationSeconds: number
) {
  addMeetingLog(meetingId, "ai", "INSIGHTS", "Writing summary, action items and chapters...");

  try {
    if (countReadyKeys() === 0) throw new Error("No Gemini API key can be used right now.");

    await Promise.all([
      saveSummary(meetingId, entries),
      saveChapters(meetingId, entries, durationSeconds).catch((err: any) => {
        log(`Chapter generation failed: ${err.message}. Continuing.`);
      }),
    ]);
    addMeetingLog(meetingId, "success", "INSIGHTS", "Summary and chapters are ready.");
  } catch (err: any) {
    log(`Summary skipped for ${meetingId}: ${err.message}`);
    addMeetingLog(meetingId, "warning", "INSIGHTS", "Skipped summary generation. The full transcript is saved.");
    await prisma.meeting
      .update({ where: { id: meetingId }, data: { summaryMarkdown: SUMMARY_SKIPPED_NOTE } })
      .catch(() => {});
  } finally {
    // Only clear our own marker: the user may have started a new transcription meanwhile.
    await prisma.meeting
      .updateMany({
        where: { id: meetingId, progressMessage: INSIGHTS_PENDING_MESSAGE },
        data: { progressMessage: "Successfully completed transcription processing!" },
      })
      .catch(() => {});
  }
}

async function saveSummary(meetingId: string, entries: TranscriptEntry[]) {
  const getName = await loadSpeakerNames(meetingId);
  const fullTranscript = entries
    .map((e) => `[${getName(normalizeSpeakerId(e.speaker_id))}] ${e.transcript}`)
    .join("\n");
  if (!fullTranscript.trim()) return;

  const insights = await generateMeetingInsights(fullTranscript);

  await prisma.$transaction(
    async (tx) => {
      await tx.meeting.update({
        where: { id: meetingId },
        data: { summaryMarkdown: insights.summary },
      });

      await replaceTasksOfSummary(tx, meetingId, insights.actionItems);
    },
    { timeout: 30000, maxWait: 10000 }
  );
}

async function saveChapters(
  meetingId: string,
  entries: TranscriptEntry[],
  durationSeconds: number
) {
  const getName = await loadSpeakerNames(meetingId);
  const chapters = await generateMeetingChapters(
    entries.map((entry) => ({
      startTime: entry.start_time_seconds,
      endTime: entry.end_time_seconds,
      speakerId: getName(normalizeSpeakerId(entry.speaker_id)),
      text: entry.transcript,
    })),
    durationSeconds
  );

  if (chapters.length > 0) {
    await prisma.meeting.update({
      where: { id: meetingId },
      data: { chaptersJson: JSON.stringify(chapters) },
    });
  }
}

export async function markAsFailed(meetingId: string, errorMessage: string) {
  log(`Marking meeting ${meetingId} as FAILED: ${errorMessage}`);
  try {
    await prisma.meeting.update({
      where: { id: meetingId },
      data: {
        status: "FAILED",
        lastError: errorMessage,
        nextRetryAt: null,
        progressMessage: `Failed: ${errorMessage}`,
      },
    });

    await notifyTranscriptFailed(meetingId);
    await notifyMeetingFailed(meetingId, errorMessage);
  } catch (err: any) {
    console.error(`Failed to mark meeting ${meetingId} as failed:`, err);
  }
}
