import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeMeeting } from "@/lib/access";
import { getSarvamJobStatus } from "@/lib/sarvam";
import { markAsFailed } from "@/lib/transcription-processor";
import { continueInBackground, restartOrFailSarvamJob } from "@/lib/transcription-runner";
import { getMeetingLogs } from "@/lib/pipeline-logger";

/** Processing continues after the response is sent, up to this many seconds on serverless hosts. */
export const maxDuration = 300;

interface RouteParams {
  params: Promise<{ meetingId: string }>;
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  const { meetingId } = await params;

  try {
    const access = await authorizeMeeting(meetingId, "VIEWER");
    if (!access.success) {
      return NextResponse.json({ error: access.error }, { status: 404 });
    }

    const meeting = await prisma.meeting.findUnique({
      where: { id: meetingId },
    });

    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    }

    if (meeting.status !== "TRANSCRIBING") {
      return NextResponse.json({
        status: meeting.status,
        progressMessage: meeting.progressMessage,
        logs: getMeetingLogs(meetingId),
      });
    }

    if (!meeting.sarvamJobId) {
      await markAsFailed(meetingId, "No transcription job ID found.");
      return NextResponse.json({
        status: "FAILED",
        progressMessage: "No transcription job ID found.",
        logs: getMeetingLogs(meetingId),
      });
    }

    // Someone is working on it, or it waits for its next try
    if (meeting.nextRetryAt && meeting.nextRetryAt > new Date()) {
      return NextResponse.json({
        status: "TRANSCRIBING",
        progressMessage: meeting.progressMessage || "Processing transcription pipeline...",
        logs: getMeetingLogs(meetingId),
      });
    }

    // 1. If this is a Gemini 3.5 Transcribe job, trigger background processing
    if (meeting.sarvamJobId.startsWith("gemini_")) {
      continueInBackground(meetingId);

      return NextResponse.json({
        status: "TRANSCRIBING",
        progressMessage: meeting.progressMessage || "Processing transcription with Google Gemini 3.5...",
        logs: getMeetingLogs(meetingId),
      });
    }

    // 2. Otherwise query Sarvam AI job status
    let jobDetails;
    try {
      jobDetails = await getSarvamJobStatus(meeting.sarvamJobId);
    } catch (err: any) {
      console.error(`[STATUS] Error fetching SARvam status for ${meetingId}: ${err.message}`);
      return NextResponse.json({
        status: "TRANSCRIBING",
        progressMessage: meeting.progressMessage || "Re-attempting status sync with Sarvam AI..."
      });
    }

    if (jobDetails.job_state === "Completed") {
      continueInBackground(meetingId);

      return NextResponse.json({
        status: "TRANSCRIBING",
        progressMessage: "Sarvam AI job completed. Triggering local processing pipeline..."
      });
    }

    if (jobDetails.job_state === "Failed") {
      const errMsg = jobDetails.error_message || "Sarvam job failed";
      console.warn(`[STATUS] Job ${meeting.sarvamJobId} failed on Sarvam: ${errMsg}. Attempting failover to next key...`);

      const outcome = await restartOrFailSarvamJob(meetingId, errMsg);
      if (outcome === "failed") {
        return NextResponse.json({ status: "FAILED", error: errMsg, progressMessage: `Failed: ${errMsg}` });
      }
      return NextResponse.json({
        status: "TRANSCRIBING",
        progressMessage: "API key exhausted. Rotated to next key in pool and resumed transcription...",
      });
    }

    const displayState =
      jobDetails.job_state === "Running"
        ? "Sarvam AI is actively transcribing..."
        : "Job queued at Sarvam AI (Waiting for resource allocation)...";

    if (meeting.progressMessage !== displayState) {
      await prisma.meeting.update({
        where: { id: meetingId },
        data: { progressMessage: displayState }
      });
      meeting.progressMessage = displayState;
    }

    return NextResponse.json({
      status: "TRANSCRIBING",
      progressMessage: meeting.progressMessage
    });
  } catch (error: any) {
    console.error(`[STATUS] CRITICAL ERROR for ${meetingId}: ${error.message}`);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
