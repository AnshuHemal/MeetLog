import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { loadConversation } from "@/lib/chat/conversation";
import { MeetingChatProvider } from "@/components/chat/meeting-chat";
import { RenameMeetingButton } from "@/components/meetings/rename-meeting-dialog";
import { WorkspaceTopbar } from "../../_components/workspace-topbar";
import { MeetingViewerClient } from "./_components/meeting-viewer-client";
import { ProcessingPlaceholder } from "./_components/processing-placeholder";
import { FailedMeetingView } from "./_components/failed-meeting-view";
import { CancelledMeetingView } from "./_components/cancelled-meeting-view";
import { areInsightsPending } from "@/lib/insights-status";
import { authorizeMeeting } from "@/lib/access";
import { isWatchingTranscript } from "@/lib/push/transcript-alerts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
/** Re-transcribing goes on after the response is sent, see lib/transcription-runner.ts. */
export const maxDuration = 300;

interface MeetingPageProps {
  params: Promise<{ slug: string; meetingId: string }>;
}

export async function generateMetadata({ params }: MeetingPageProps): Promise<Metadata> {
  const { meetingId } = await params;
  const access = await authorizeMeeting(meetingId, "VIEWER");
  if (!access.success) return { title: "Meeting Transcription" };

  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: { title: true },
  });
  return { title: meeting ? `${meeting.title} — Transcript` : "Meeting Transcription" };
}

export default async function MeetingPage({ params }: MeetingPageProps) {
  const { slug, meetingId } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    include: { workspace: true },
  });

  if (!membership) notFound();

  const [meeting, chatMessages] = await Promise.all([
    prisma.meeting.findFirst({
      where: { id: meetingId, workspaceId: membership.workspaceId },
      include: {
        segments: {
          orderBy: { index: "asc" },
        },
        speakerLabels: true,
        actionItems: {
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    loadConversation({ workspaceId: membership.workspaceId, userId: user.id, meetingId }),
  ]);

  if (!meeting) notFound();

  const renameButton = <RenameMeetingButton meetingId={meeting.id} title={meeting.title} />;

  if (meeting.status === "TRANSCRIBING" || meeting.status === "UPLOADED") {
    return (
      <div className="flex flex-1 flex-col overflow-y-auto">
        <WorkspaceTopbar
          workspaceName={membership.workspace.name}
          workspaceSlug={slug}
          pageTitle={meeting.title}
          titleAction={renameButton}
          backHref={`/workspace/${slug}/meetings`}
        />
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <ProcessingPlaceholder 
            meetingId={meetingId} 
            workspaceSlug={slug} 
            title={meeting.title} 
            isWatching={await isWatchingTranscript(meetingId, user.id)}
          />
        </main>
      </div>
    );
  }

  if (meeting.status === "FAILED") {
    return (
      <div className="flex flex-1 flex-col overflow-y-auto">
        <WorkspaceTopbar
          workspaceName={membership.workspace.name}
          workspaceSlug={slug}
          pageTitle={meeting.title}
          titleAction={renameButton}
          backHref={`/workspace/${slug}/meetings`}
        />
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <FailedMeetingView
            meetingId={meetingId}
            workspaceSlug={slug}
            lastError={meeting.lastError}
            retryCount={meeting.retryCount}
          />
        </main>
      </div>
    );
  }

  if (meeting.status === "CANCELLED") {
    return (
      <div className="flex flex-1 flex-col overflow-y-auto">
        <WorkspaceTopbar
          workspaceName={membership.workspace.name}
          workspaceSlug={slug}
          pageTitle={meeting.title}
          titleAction={renameButton}
          backHref={`/workspace/${slug}/meetings`}
        />
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <CancelledMeetingView
            meetingId={meetingId}
            workspaceSlug={slug}
            title={meeting.title}
            durationSeconds={meeting.durationSeconds}
          />
        </main>
      </div>
    );
  }

  const speakerMap: Record<string, string> = {};
  meeting.speakerLabels.forEach((label) => {
    speakerMap[label.speakerId] = label.displayName;
  });

  const effectiveDuration = meeting.durationSeconds && meeting.durationSeconds > 0
    ? meeting.durationSeconds
    : (meeting.segments.reduce((max, s) => Math.max(max, s.endTime || 0), 0) || 0);

  return (
    <div className="flex flex-1 flex-col overflow-hidden pt-safe lg:pt-0">
      {/* On phones the viewer's own header has the title and the back button. */}
      <WorkspaceTopbar
        workspaceName={membership.workspace.name}
        workspaceSlug={slug}
        pageTitle={meeting.title}
        titleAction={renameButton}
        className="hidden lg:block"
      />
      <MeetingChatProvider workspaceSlug={slug} meetingId={meeting.id} initialMessages={chatMessages}>
        <MeetingViewerClient
          meeting={{
            id: meeting.id,
            title: meeting.title,
            description: meeting.description,
            audioUrl: meeting.audioUrl,
            durationSeconds: effectiveDuration,
            status: meeting.status,
            summaryMarkdown: meeting.summaryMarkdown,
            chaptersJson: meeting.chaptersJson,
            isPublic: meeting.isPublic,
            shareToken: meeting.shareToken,
          }}
          segments={(() => {
            const uniqueMap = new Map<string, (typeof meeting.segments)[0]>();
            meeting.segments.forEach((seg) => {
              const key = `${seg.speakerId}_${Math.floor(seg.startTime)}_${seg.text.trim().toLowerCase()}`;
              if (!uniqueMap.has(key)) {
                uniqueMap.set(key, seg);
              }
            });
            return Array.from(uniqueMap.values()).map((seg) => ({
              id: seg.id,
              speakerId: seg.speakerId,
              startTime: seg.startTime,
              endTime: seg.endTime,
              text: seg.text,
              index: seg.index,
              highlightColor: seg.highlightColor,
              noteText: seg.noteText,
              sentiment: seg.sentiment,
              isEdited: seg.isEdited,
            }));
          })()}
          speakerMap={speakerMap}
          actionItems={meeting.actionItems.map((item) => ({
            id: item.id,
            taskDescription: item.taskDescription,
            assigneeName: item.assigneeName,
            status: item.status,
          }))}
          workspaceSlug={slug}
          insightsPending={areInsightsPending(meeting)}
        />
      </MeetingChatProvider>
    </div>
  );
}
