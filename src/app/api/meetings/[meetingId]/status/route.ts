import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeMeeting } from "@/lib/access";
import { markAsFailed } from "@/lib/transcription-processor";
import { continueInBackground } from "@/lib/transcription-runner";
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

    if (!meeting.transcriptionJobId) {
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

    continueInBackground(meetingId);

    return NextResponse.json({
      status: "TRANSCRIBING",
      progressMessage: meeting.progressMessage || "Processing transcription with Google Gemini 3.5...",
      logs: getMeetingLogs(meetingId),
    });
  } catch (error: any) {
    console.error(`[STATUS] CRITICAL ERROR for ${meetingId}: ${error.message}`);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
