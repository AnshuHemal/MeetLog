import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { detailsInclude, toMeetingDetails } from "@/lib/meeting-details/server";
import type { MeetingDetails } from "@/lib/meeting-details/types";
import { toTask } from "@/lib/tasks/server";
import { MeetingViewerClient } from "@/app/(workspace)/workspace/[slug]/meetings/[meetingId]/_components/meeting-viewer-client";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";

interface SharePageProps {
  params: Promise<{ token: string }>;
}

export async function generateMetadata({ params }: SharePageProps): Promise<Metadata> {
  const { token } = await params;
  const meeting = await prisma.meeting.findUnique({
    where: { shareToken: token },
    select: { title: true, isPublic: true },
  });
  
  if (!meeting || !meeting.isPublic) {
    return { title: "Access Denied" };
  }
  
  return { title: `${meeting.title} — Shared Transcript` };
}

/** Anyone with the link can see this. Who listened, and for whom people work, stays in the workspace. */
function getPublicDetails(details: MeetingDetails): MeetingDetails {
  return { ...details, speakers: details.speakers.map((speaker) => ({ ...speaker, company: null })), others: [] };
}

export default async function SharePage({ params }: SharePageProps) {
  const { token } = await params;

  const meeting = await prisma.meeting.findUnique({
    where: { shareToken: token, isPublic: true },
    include: {
      segments: {
        orderBy: { index: "asc" },
      },
      ...detailsInclude,
      actionItems: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!meeting) {
    notFound();
  }

  const maxSegmentEnd = meeting.segments.reduce((max, s) => Math.max(max, s.endTime || 0), 0);
  const effectiveDuration = maxSegmentEnd > 0 ? Math.round(maxSegmentEnd) : (meeting.durationSeconds || 0);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background px-safe pt-safe">
      {}
      <header className="flex h-14 items-center justify-between border-b border-border bg-card px-4 shrink-0 sm:px-6">
        <div className="flex items-center gap-2">
          <Logo asLink={false} size={24} />
          <span className="text-[10px] font-bold bg-primary/10 text-primary px-2.5 py-0.5 rounded-full border border-primary/20">SHARED VIEW</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-[11px] text-muted-foreground font-mono hidden sm:block">
            Public access view-only transcript
          </div>
          <ThemeToggle />
        </div>
      </header>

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
          shareToken: meeting.shareToken,
        }}
        segments={meeting.segments.map((seg) => ({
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
        }))}
        details={getPublicDetails(toMeetingDetails(meeting))}
        actionItems={meeting.actionItems.map(toTask)}
        workspaceSlug="shared"
        isReadOnly={true}
      />
    </div>
  );
}
