import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { toTask } from "@/lib/tasks/server";
import { WorkspaceTopbar } from "../_components/workspace-topbar";
import { TasksKanbanClient } from "./_components/tasks-kanban-client";

export const metadata: Metadata = { title: "Tasks" };

interface TasksPageProps {
  params: Promise<{ slug: string }>;
}

export default async function TasksPage({ params }: TasksPageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    select: { workspace: { select: { id: true, name: true } } },
  });
  if (!membership) notFound();

  const { workspace } = membership;
  const [tasks, meetings] = await Promise.all([
    prisma.actionItem.findMany({ where: { meeting: { workspaceId: workspace.id } } }),
    prisma.meeting.findMany({
      where: { workspaceId: workspace.id },
      select: { id: true, title: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-background">
      <WorkspaceTopbar workspaceName={workspace.name} workspaceSlug={slug} pageTitle="Tasks Board" />
      <TasksKanbanClient workspaceSlug={slug} initialTasks={tasks.map(toTask)} meetings={meetings} />
    </div>
  );
}
