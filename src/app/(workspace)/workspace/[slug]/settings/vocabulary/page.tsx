import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadWords } from "@/lib/dictionary/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { WorkspaceTopbar } from "../../_components/workspace-topbar";
import { Dictionary } from "./_components/dictionary";

export const metadata: Metadata = { title: "AI Calibration" };

interface AiCalibrationPageProps {
  params: Promise<{ slug: string }>;
}

export default async function AiCalibrationPage({ params }: AiCalibrationPageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    select: { role: true, workspace: { select: { id: true, name: true } } },
  });
  if (!membership) notFound();

  const { role, workspace } = membership;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <WorkspaceTopbar workspaceName={workspace.name} workspaceSlug={slug} pageTitle="AI Calibration" />
      <div className="@container/page flex-1 overflow-y-auto">
        <Dictionary slug={slug} initialWords={await loadWords(workspace.id)} canEdit={role !== "VIEWER"} />
      </div>
    </div>
  );
}
