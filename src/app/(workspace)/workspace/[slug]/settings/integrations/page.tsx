import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { decryptCredential } from "@/lib/integration-credentials";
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
        type: i.type,
        // The credential itself never goes back to the browser, only whether there is one.
        hasCredential: decryptCredential(i.webhookUrl ?? i.apiKey, i) !== null,
        projectKey: i.projectKey,
        teamId: i.teamId,
      }))}
      />
    </div>
  );
}
