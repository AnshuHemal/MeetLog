import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadAnalyticsFacts } from "@/lib/analytics/facts";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { WorkspaceTopbar } from "../_components/workspace-topbar";
import { AnalyticsClient } from "./_components/analytics-client";

export const metadata: Metadata = {
  title: "Analytics",
  description: "Meeting time, tasks and speaking time of your workspace.",
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function AnalyticsPage({ params }: PageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    select: { role: true, workspace: { select: { id: true, name: true } } },
  });
  if (!membership) notFound();

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <WorkspaceTopbar workspaceName={membership.workspace.name} workspaceSlug={slug} pageTitle="Analytics" />
      <AnalyticsClient
        workspaceSlug={slug}
        facts={await loadAnalyticsFacts(membership.workspace.id)}
        canEdit={membership.role !== "VIEWER"}
      />
    </div>
  );
}
