import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { FadeIn, StaggerChildren } from "@/components/motion/fade-in";
import { ReceivedInvitations } from "@/components/team/received-invitations";
import { loadReceivedInvitations } from "@/lib/team/invitations";
import { NewWorkspaceCard, WorkspaceCard } from "./_components/workspace-card";
import { LayoutGrid } from "lucide-react";

export const metadata: Metadata = { title: `Choose a workspace` };

export default async function DashboardPage() {
  const user = await requireUser();

  const [memberships, invitations] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { userId: user.id },
      include: {
        workspace: {
          include: {
            _count: { select: { members: true, meetings: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    loadReceivedInvitations(user),
  ]);

  const workspaces = memberships.map((m) => ({
    id: m.workspace.id,
    name: m.workspace.name,
    slug: m.workspace.slug,
    logo: m.workspace.logo,
    role: m.role,
    memberCount: m.workspace._count.members,
    meetingCount: m.workspace._count.meetings,
  }));

  return (
    <div className="w-full space-y-6 sm:space-y-8">
      <FadeIn direction="down" className="flex items-center gap-4">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 ring-1 ring-primary/20">
          <LayoutGrid className="size-7 text-primary" />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}
          </h1>
          <p className="mt-1 text-muted-foreground">Choose a workspace to continue, or create a new one.</p>
        </div>
      </FadeIn>

      <ReceivedInvitations invitations={invitations} />

      {/* As many columns as fit. Together they always fill the row. */}
      <StaggerChildren className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] items-stretch gap-4 sm:gap-6">
        {workspaces.map((ws) => (
          <WorkspaceCard key={ws.id} workspace={ws} />
        ))}
        <NewWorkspaceCard />
      </StaggerChildren>
    </div>
  );
}
