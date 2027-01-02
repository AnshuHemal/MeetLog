import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Building2, KeyRound, Trash2, UserRound, UsersRound } from "lucide-react";
import { planAccountDeletion } from "@/lib/deletion/account";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { canInvite } from "@/lib/team/roles";
import { loadSentInvitations, loadTeam } from "@/lib/team/server";
import { WorkspaceTopbar } from "../_components/workspace-topbar";
import { DeleteAccount } from "./_components/delete-account";
import { DeleteWorkspace } from "./_components/delete-workspace";
import { Members } from "./_components/members";
import { PasswordForm } from "./_components/password-form";
import { ProfileForm } from "./_components/profile-form";
import { SettingsSection } from "./_components/settings-section";
import { WorkspaceForm } from "./_components/workspace-form";

export const metadata: Metadata = { title: "Settings" };

const SIGN_IN_NAMES: Record<string, string> = { google: "Google", github: "GitHub" };

interface SettingsPageProps {
  params: Promise<{ slug: string }>;
}

export default async function SettingsPage({ params }: SettingsPageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    select: { role: true, workspace: { select: { id: true, name: true, _count: { select: { meetings: true, members: true } } } } },
  });
  if (!membership) notFound();

  const { role, workspace } = membership;
  const [accounts, deletionPlan, members, invitations] = await Promise.all([
    prisma.account.findMany({ where: { userId: user.id }, select: { providerId: true } }),
    planAccountDeletion(user.id),
    loadTeam(workspace.id, user.id),
    canInvite(role) ? loadSentInvitations(workspace.id) : [],
  ]);
  const signIns = accounts.map(({ providerId }) => providerId);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <WorkspaceTopbar workspaceName={workspace.name} workspaceSlug={slug} pageTitle="Settings" />
      <div className="@container/page flex-1 overflow-y-auto">
        <div className="grid gap-4 p-4 sm:gap-6 sm:p-6 @4xl/page:grid-cols-2">
          <SettingsSection order={0} icon={<UserRound className="size-5" />} title="Your profile" description="How you appear in MeetLog.">
            <ProfileForm user={user} />
          </SettingsSection>
          <SettingsSection order={1} icon={<KeyRound className="size-5" />} title="Password" description="For signing in with your email address.">
            <PasswordForm
              email={user.email}
              hasPassword={signIns.includes("credential")}
              otherSignIns={signIns.flatMap((id) => SIGN_IN_NAMES[id] ?? [])}
            />
          </SettingsSection>
          <SettingsSection order={2} icon={<UsersRound className="size-5" />} title="Members" description="Everybody here can open all meetings of this workspace." isWide>
            <Members slug={slug} workspaceName={workspace.name} ownRole={role} members={members} invitations={invitations} />
          </SettingsSection>
          <SettingsSection order={3} icon={<Building2 className="size-5" />} title="Workspace" description="The place where your meetings are.">
            <WorkspaceForm slug={slug} name={workspace.name} canRename={role === "OWNER" || role === "ADMIN"} />
          </SettingsSection>
          <SettingsSection order={4} icon={<Trash2 className="size-5" />} title="Delete" description="Gone for good. We cannot bring it back." isDangerous>
            {role === "OWNER" && (
              <DeleteWorkspace slug={slug} name={workspace.name} meetings={workspace._count.meetings} otherPeople={workspace._count.members - 1} />
            )}
            <DeleteAccount email={user.email} plan={deletionPlan} />
          </SettingsSection>
        </div>
      </div>
    </div>
  );
}
