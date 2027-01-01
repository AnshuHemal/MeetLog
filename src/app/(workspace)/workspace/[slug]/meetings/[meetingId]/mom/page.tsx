import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { authorizeMeeting } from "@/lib/access";
import { detailsInclude, loadVoiceSamples, toMeetingDetails } from "@/lib/meeting-details/server";
import { loadSentEmails } from "@/lib/minutes/email/server";
import { loadMinutes, loadQuotes, loadVersion } from "@/lib/minutes/server";
import { prisma } from "@/lib/prisma";
import { getRecordingUrl } from "@/lib/recording-url";
import { getYouTubeVideoId } from "@/lib/youtube";
import { requireUser } from "@/lib/session";
import { taskOrder, toTask } from "@/lib/tasks/server";
import { WorkspaceTopbar } from "../../../_components/workspace-topbar";
import { MinutesPage } from "./_components/minutes-page";

/** Writing goes on after the response is sent, see startDraftAction. */
export const maxDuration = 300;

interface MomPageProps {
  params: Promise<{ slug: string; meetingId: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}

export async function generateMetadata({ params }: Pick<MomPageProps, "params">): Promise<Metadata> {
  const { meetingId } = await params;
  const access = await authorizeMeeting(meetingId, "VIEWER");
  const meeting = access.success && (await prisma.meeting.findUnique({ where: { id: meetingId }, select: { title: true } }));
  return { title: meeting ? `MOM: ${meeting.title}` : "MOM" };
}

export default async function MomPage({ params, searchParams }: MomPageProps) {
  const [{ slug, meetingId }, query] = await Promise.all([params, searchParams]);
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    select: { role: true, workspaceId: true, workspace: { select: { name: true } } },
  });
  if (!membership) notFound();

  const meeting = await prisma.meeting.findFirst({
    where: { id: meetingId, workspaceId: membership.workspaceId },
    select: {
      title: true,
      status: true,
      audioUrl: true,
      durationSeconds: true,
      heldAt: true,
      mode: true,
      createdAt: true,
      ...detailsInclude,
      actionItems: { orderBy: taskOrder },
    },
  });
  if (!meeting) notFound();

  const meetingHref = `/workspace/${slug}/meetings/${meetingId}`;
  if (meeting.status !== "COMPLETED") redirect(meetingHref);

  const details = toMeetingDetails(meeting);
  const names = new Map(details.speakers.map(({ speakerId, name }) => [speakerId, name]));
  const tasks = meeting.actionItems.map(toTask);
  const [minutes, voiceSamples] = await Promise.all([loadMinutes(meetingId), loadVoiceSamples(meetingId)]);

  // The version in the address. Without one, the newest while the MOM is final, and otherwise the draft
  const { versions, isFinal } = minutes;
  const version = versions.find(({ number }) => String(number) === query.version) ?? (isFinal ? versions.at(0) : undefined);
  const record = version ? await loadVersion(meetingId, version.number) : null;
  const canEdit = membership.role !== "VIEWER";
  const emails = version && canEdit ? await loadSentEmails(meetingId, version.number) : []; // Addresses are not for everybody

  const moments = [...(record?.lines ?? [...minutes.points, ...tasks])].flatMap(({ saidAt }) => saidAt ?? []);
  const quotes = await loadQuotes(meetingId, moments, (speakerId) => names.get(speakerId) ?? speakerId);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <WorkspaceTopbar workspaceName={membership.workspace.name} workspaceSlug={slug} pageTitle={`MOM: ${meeting.title}`} backHref={meetingHref} />
      <MinutesPage
        meeting={{ id: meetingId, title: meeting.title, href: meetingHref, durationSeconds: meeting.durationSeconds }}
        recordingUrl={getYouTubeVideoId(meeting.audioUrl) ? null : getRecordingUrl(meeting.audioUrl)}
        details={details}
        tasks={tasks}
        minutes={minutes}
        quotes={quotes}
        voiceSamples={voiceSamples}
        canEdit={canEdit}
        final={version && record ? { version, record, emails } : null}
      />
    </div>
  );
}
