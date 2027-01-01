"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorizeWorkspace } from "@/lib/access";
import { checkDriveLink, checkNewRecording } from "@/lib/recording-access";
import { HELD_AT_ERROR, readHeldAt } from "@/lib/meeting-details/server";
import { parsePublicUrl } from "@/lib/public-url";
import { watchTranscript } from "@/lib/push/transcript-alerts";
import { continueInBackground, createTranscriptionJobId } from "@/lib/transcription-runner";
import { getYouTubeVideoId, toYouTubeUrl } from "@/lib/youtube";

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

    const refused = checkNewRecording(audioUrl, access.workspaceId);
    if (refused) return refused;

    const heldAt = readHeldAt(payload.heldAt);
    if (heldAt === undefined) return { success: false, error: HELD_AT_ERROR };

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
      await prisma.meeting.update({
        where: { id: meeting.id },
        data: {
          status: "TRANSCRIBING",
          transcriptionJobId: createTranscriptionJobId(meeting.id),
          progressMessage: "Queued for Google Gemini 3.5 audio intelligence pipeline...",
        },
      });

      await watchTranscript(meeting.id, access.user.id);
      continueInBackground(meeting.id);

      revalidatePath(`/workspace/${payload.workspaceSlug}`);
      return { success: true, meetingId: meeting.id };

    } catch (error: any) {
      console.error("Failed to start the transcription of meeting:", meeting.id, error);

      const friendlyError = error.message || "Failed to initialize transcription job.";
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

/** A video on YouTube stays there. Everything else is copied to our storage. */
async function openLink(link: string, workspaceId: string, title: string) {
  const videoId = getYouTubeVideoId(link);
  if (!videoId) {
    const { ingestMediaLink } = await import("@/lib/link-fetcher");
    return ingestMediaLink(link, workspaceId, title);
  }

  const { inspectYouTubeVideo } = await import("@/lib/gemini-youtube");
  const video = await inspectYouTubeVideo(videoId);
  return { audioUrl: toYouTubeUrl(videoId), title: video.title ?? "YouTube video", durationSeconds: video.durationSeconds };
}

export async function importMeetingFromLinkAction(payload: {
  workspaceSlug: string;
  url: string;
  heldAt?: string | null;
  title: string;
  description?: string;
  numSpeakers?: number;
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
      const refused = await checkDriveLink(mediaUrl.href, access.workspaceId);
      if (refused) return refused;
    }

    const ingested = await openLink(mediaUrl.href, access.workspaceId, payload.title);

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
    });
  } catch (error: any) {
    console.error("[IMPORT MEETING FROM LINK ACTION ERROR]", error);
    return {
      success: false,
      error: error.message || "Failed to ingest media from the provided link.",
    };
  }
}