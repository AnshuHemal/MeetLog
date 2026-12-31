import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { isAppAdmin } from "@/lib/access";
import { getVapidKeys } from "@/lib/push/vapid";
import { WorkspaceShell } from "./_components/workspace-shell";
import { WorkspaceProvider } from "@/components/providers/workspace-provider";
import type { WorkspaceRole } from "@/generated/prisma/enums";
import { GlobalShortcutsProvider } from "@/components/shared/global-shortcuts-provider";

interface WorkspaceLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export default async function WorkspaceLayout({
  children,
  params,
}: WorkspaceLayoutProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    include: {
      workspace: {
        include: {
          members: {
            include: {
              user: { select: { id: true, name: true, email: true, image: true } },
            },
          },
        },
      },
    },
  });

  if (!membership) notFound();

  const { workspace } = membership;

  const userWorkspaces = await prisma.workspaceMember.findMany({
    where: { userId: user.id },
    select: { workspace: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "asc" },
  });

  const memberList = workspace.members.map((m) => ({
    id: m.user.id,
    name: m.user.name,
    image: m.user.image,
    email: m.user.email,
  }));

  return (
    <WorkspaceProvider
      value={{
        workspaceId:   workspace.id,
        workspaceSlug: workspace.slug,
        workspaceName: workspace.name,
        currentUserRole: membership.role as WorkspaceRole,
        projects:      [],
        members:       memberList,
      }}
    >
      <GlobalShortcutsProvider>
        <WorkspaceShell
          workspace={{
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
            logo: workspace.logo,
          }}
          userWorkspaces={userWorkspaces.map((m) => m.workspace)}
          isAppAdmin={isAppAdmin(user)}
          pushPublicKey={getVapidKeys()?.publicKey ?? null}
          user={{ id: user.id, name: user.name, email: user.email, image: user.image }}
        >
          {children}
        </WorkspaceShell>
      </GlobalShortcutsProvider>
    </WorkspaceProvider>
  );
}
