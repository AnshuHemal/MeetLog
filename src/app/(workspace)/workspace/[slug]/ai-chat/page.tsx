import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { loadConversation } from "@/lib/chat/conversation";
import { WorkspaceTopbar } from "../_components/workspace-topbar";
import { AIChatClient } from "./_components/ai-chat-client";

export const metadata: Metadata = { title: "Ask AI" };

interface AIChatPageProps {
  params: Promise<{ slug: string }>;
}

export default async function AIChatPage({ params }: AIChatPageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    select: { workspace: { select: { id: true, name: true } } },
  });
  if (!membership) notFound();

  const { workspace } = membership;
  const finishedMeetings = { workspaceId: workspace.id, status: "COMPLETED" } as const;
  const [messages, meetingCount, latestMeeting] = await Promise.all([
    loadConversation({ workspaceId: workspace.id, userId: user.id, meetingId: null }),
    prisma.meeting.count({ where: finishedMeetings }),
    prisma.meeting.findFirst({ where: finishedMeetings, orderBy: { createdAt: "desc" }, select: { title: true } }),
  ]);

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-background">
      <WorkspaceTopbar workspaceName={workspace.name} workspaceSlug={slug} pageTitle="Ask AI" />
      <AIChatClient
        workspaceSlug={slug}
        initialMessages={messages}
        meetingCount={meetingCount}
        latestMeetingTitle={latestMeeting?.title ?? null}
      />
    </div>
  );
}
