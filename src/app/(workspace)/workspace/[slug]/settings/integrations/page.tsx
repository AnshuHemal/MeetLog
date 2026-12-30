import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { WorkspaceTopbar } from "../../_components/workspace-topbar";
import { IntegrationsPageClient } from "./_components/integrations-page-client";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Integrations",
  description: "Connect MeetLog to Slack, Jira, Linear, and Notion.",
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function IntegrationsPage({ params }: PageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    include: {
      workspace: {
        include: { integrations: true },
      },
    },
  });

  if (!membership) notFound();

  const canManage = membership.role === "OWNER" || membership.role === "ADMIN";

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <WorkspaceTopbar
        workspaceName={membership.workspace.name}
        workspaceSlug={slug}
        pageTitle="Integrations"
        className="lg:hidden"
      />
      <IntegrationsPageClient
      workspaceSlug={slug}
      canManage={canManage}
      integrations={membership.workspace.integrations.map((i) => ({
        id: i.id,
        type: i.type,
        // Credentials only reach the browser of people who may change them.
        webhookUrl: canManage ? i.webhookUrl : null,
        apiKey: canManage ? i.apiKey : null,
        projectKey: i.projectKey,
        teamId: i.teamId,
        isActive: i.isActive,
      }))}
      />
    </div>
  );
}
