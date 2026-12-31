"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { startSarvamTranscriptionJob } from "@/lib/sarvam";
import { authorizeWorkspace } from "@/lib/access";
import { checkNewRecording } from "@/lib/recording-access";
import { HELD_AT_ERROR, readHeldAt } from "@/lib/meeting-details/server";
import { parsePublicUrl } from "@/lib/public-url";
import { watchTranscript } from "@/lib/push/transcript-alerts";
import { continueInBackground } from "@/lib/transcription-runner";

export type CreateMeetingResult =
  | { success: true; meetingId: string; error?: never }
  | { success: false; error: string; meetingId?: never };

export async function createMeetingAction(payload: {
  workspaceSlug: string;
  title: string;
  description?: string;
  /** When the meeting began, as an ISO date. */
  heldAt?: string | null;
  audioUrl: string;
  durationSeconds: number;
  languageCode: string;
  numSpeakers?: number;
  provider?: "GEMINI" | "SARVAM";
}): Promise<CreateMeetingResult> {
  try {
    const access = await authorizeWorkspace(payload.workspaceSlug, "MEMBER");
    if (!access.success) return access;

    const audioUrl = payload.audioUrl?.trim();
    if (!audioUrl) {
      return {
        success: false,
        error: "Audio URL is missing. The file upload may have failed — please try again.",
      };
    }

    const refused = await checkNewRecording(audioUrl, access.workspaceId);
    if (refused) return refused;

    const heldAt = readHeldAt(payload.heldAt);
    if (heldAt === undefined) return { success: false, error: HELD_AT_ERROR };

    const selectedProvider = payload.provider || "GEMINI";

    const meeting = await prisma.meeting.create({
      data: {
        workspaceId: access.workspaceId,
        title: payload.title,
        description: payload.description,
        heldAt,
        audioUrl,
        durationSeconds: payload.durationSeconds,
        status: "UPLOADED",
        languageCode: payload.languageCode,
        numSpeakers: payload.numSpeakers,
      },
    });

    try {
      let transcriptionJobId: string;

      if (selectedProvider === "GEMINI") {
        // Fast async job initializer: return immediately to prevent Vercel Server Action timeouts
        transcriptionJobId = `gemini_${meeting.id}_${Date.now()}`;
      } else {
        transcriptionJobId = await startSarvamTranscriptionJob(
          audioUrl,
          payload.languageCode,
          payload.numSpeakers
        );
      }

      await prisma.meeting.update({
        where: { id: meeting.id },
        data: {
          status: "TRANSCRIBING",
          sarvamJobId: transcriptionJobId,
          progressMessage:
            selectedProvider === "GEMINI"
              ? "Queued for Google Gemini 3.5 audio intelligence pipeline..."
              : "Job submitted to Sarvam AI cluster...",
        },
      });

      await watchTranscript(meeting.id, access.user.id);
      continueInBackground(meeting.id);

      revalidatePath(`/workspace/${payload.workspaceSlug}`);
      return { success: true, meetingId: meeting.id };

    } catch (error: any) {
      console.error(`Failed to initialize ${selectedProvider} job for meeting:`, meeting.id, error);

      let friendlyError = error.message || "Failed to initialize transcription job.";
      if (selectedProvider === "SARVAM") {
        if (
          friendlyError.includes("No active Sarvam API keys") ||
          friendlyError.includes("No credits available") ||
          friendlyError.includes("402")
        ) {
          friendlyError =
            "All Sarvam API keys are currently out of credits. Please add fresh keys in Settings > API Key Pool.";
        }
      } else if (selectedProvider === "GEMINI") {
        if (
          friendlyError.includes("No active Gemini API keys") ||
          friendlyError.includes("429") ||
          friendlyError.includes("quota")
        ) {
          friendlyError =
            "Gemini API rate limit or quota exceeded. Please check your Gemini API key in Settings > API Key Pool.";
        }
      }

      await prisma.meeting.update({
        where: { id: meeting.id },
        data: {
          status: "FAILED",
          lastError: friendlyError,
          progressMessage: `Failed: ${friendlyError}`,
        },
      });

      return { success: false, error: friendlyError };
    }
  } catch (outerError: any) {
    console.error("[CREATE MEETING ACTION CRITICAL ERROR]", outerError);
    return {
      success: false,
      error: outerError.message || "An unexpected server error occurred.",
    };
  }
}

export async function importMeetingFromLinkAction(payload: {
  workspaceSlug: string;
  url: string;
  heldAt?: string | null;
  title: string;
  description?: string;
  numSpeakers?: number;
  provider?: "GEMINI" | "SARVAM";
}): Promise<CreateMeetingResult> {
  try {
    const access = await authorizeWorkspace(payload.workspaceSlug, "MEMBER");
    if (!access.success) return access;

    // Before the recording is fetched, which takes a while
    if (readHeldAt(payload.heldAt) === undefined) return { success: false, error: HELD_AT_ERROR };

    const mediaUrl = parsePublicUrl(payload.url ?? "");
    if (!mediaUrl) {
      return { success: false, error: "Please enter a valid public media or YouTube URL." };
    }
    if (mediaUrl.hostname === "drive.google.com") {
      const refused = await checkNewRecording(mediaUrl.href, access.workspaceId);
      if (refused) return refused;
    }

    const { ingestMediaLink } = await import("@/lib/link-fetcher");
    const ingested = await ingestMediaLink(mediaUrl.href, payload.title);

    // Route ingested audio stream directly through speech transcription & multi-speaker diarization
    return createMeetingAction({
      workspaceSlug: payload.workspaceSlug,
      title: payload.title || ingested.title,
      description: payload.description,
      heldAt: payload.heldAt,
      audioUrl: ingested.audioUrl,
      durationSeconds: ingested.durationSeconds,
      languageCode: "unknown",
      numSpeakers: payload.numSpeakers,
      provider: payload.provider || "GEMINI",
    });
  } catch (error: any) {
    console.error("[IMPORT MEETING FROM LINK ACTION ERROR]", error);
    return {
      success: false,
      error: error.message || "Failed to ingest media from the provided link.",
    };
  }
}