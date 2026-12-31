"use client";

import { useEffect } from "react";
import { MobileMenuProvider } from "@/components/providers/mobile-menu-provider";
import { NotificationsProvider } from "@/components/notifications/notifications-provider";
import { GlobalTranscriptionDock } from "@/components/shared/global-transcription-dock";
import { LAST_WORKSPACE_COOKIE } from "@/config/pwa";
import { useRefreshOnResume } from "@/hooks/use-refresh-on-resume";
import { MobileMenuSheet } from "./mobile-menu-sheet";
import { MobileTabBar } from "./mobile-tab-bar";
import type { ShellUser } from "./workspace-nav";
import { WorkspaceSidebar } from "./workspace-sidebar";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

interface WorkspaceShellProps {
  workspace: { id: string; name: string; slug: string; logo: string | null };
  userWorkspaces: { id: string; name: string; slug: string }[];
  isAppAdmin: boolean;
  user: ShellUser;
  pushPublicKey: string | null;
  children: React.ReactNode;
}

/** Sidebar on desktops, tab bar on phones and tablets, with the page in between. */
export function WorkspaceShell({ workspace, userWorkspaces, isAppAdmin, user, pushPublicKey, children }: WorkspaceShellProps) {
  useRefreshOnResume();

  // The home screen icon opens the workspace that was used last.
  useEffect(() => {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${LAST_WORKSPACE_COOKIE}=${encodeURIComponent(workspace.slug)}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`;
  }, [workspace.slug]);

  return (
    <NotificationsProvider publicKey={pushPublicKey} userId={user.id}>
      <MobileMenuProvider>
        <div className="flex h-dvh overflow-hidden">
          <WorkspaceSidebar workspace={workspace} userWorkspaces={userWorkspaces} isAppAdmin={isAppAdmin} user={user} />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex min-h-0 flex-1 flex-col px-safe">{children}</div>
            <GlobalTranscriptionDock workspaceSlug={workspace.slug} />
            <MobileTabBar workspaceSlug={workspace.slug} />
          </div>
        </div>
        <MobileMenuSheet workspace={workspace} userWorkspaces={userWorkspaces} isAppAdmin={isAppAdmin} user={user} />
      </MobileMenuProvider>
    </NotificationsProvider>
  );
}
