"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Check, ChevronsUpDown, CircleHelp, Download, LogOut, Plus } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn, getInitials } from "@/lib/utils";
import { usePwa } from "@/components/pwa/pwa-provider";
import { NotificationSwitch } from "@/components/notifications/notification-switch";
import { LogoutConfirmationModal } from "@/components/shared/logout-confirmation-modal";
import { useState } from "react";
import { getWorkspaceNav, isNavItemActive, type NavItem, type ShellUser } from "./workspace-nav";

interface WorkspaceSidebarProps {
  workspace: { id: string; name: string; slug: string; logo: string | null };
  userWorkspaces: { id: string; name: string; slug: string }[];
  isAppAdmin: boolean;
  user: ShellUser;
}

export function WorkspaceSidebar({
  workspace,
  userWorkspaces,
  isAppAdmin,
  user,
}: WorkspaceSidebarProps) {
  const pathname = usePathname();
  const { canInstall, install } = usePwa();
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const nav = getWorkspaceNav(workspace.slug, isAppAdmin);
  const mainItems = [nav.home, nav.upload, nav.meetings, nav.askAi, nav.tasks, nav.analytics];
  const settingsItems = [nav.settings, nav.vocabulary, nav.integrations, nav.apiKeys].filter((item): item is NavItem => item !== null);

  const renderItem = (item: NavItem) => (
    <Link
      key={item.href}
      href={item.href}
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
        isNavItemActive(pathname, item) ? "bg-accent text-accent-foreground" : "text-sidebar-foreground/70 hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <item.icon className="size-4 shrink-0" />{item.label}
    </Link>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-hidden">
      {}
      <div className="px-3 py-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="flex h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-sidebar-foreground hover:bg-accent hover:text-accent-foreground">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-bold text-primary overflow-hidden">
                  {workspace.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={workspace.logo} alt={workspace.name} className="size-full object-cover rounded-md" />
                  ) : (
                    workspace.name.charAt(0).toUpperCase()
                  )}
                </div>
                <span className="truncate text-sm font-semibold text-sidebar-foreground">{workspace.name}</span>
              </div>
              <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56" sideOffset={4}>
            <DropdownMenuLabel className="text-sm font-medium text-muted-foreground">Workspaces</DropdownMenuLabel>
            {userWorkspaces.map((ws) => (
              <DropdownMenuItem key={ws.id} asChild>
                <Link href={`/workspace/${ws.slug}`} className="flex items-center gap-2">
                  <div className="flex size-5 shrink-0 items-center justify-center rounded bg-primary/10 text-[10px] font-bold text-primary">
                    {ws.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="flex-1 truncate">{ws.name}</span>
                  {ws.slug === workspace.slug && <Check className="size-3.5 text-primary" />}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/onboarding" className="flex items-center gap-2 text-muted-foreground">
                <Plus className="size-4" />Create workspace
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {}
      <nav className="flex-1 px-2 py-2 space-y-0.5 overflow-y-auto">
        {mainItems.map(renderItem)}
      </nav>

      <Separator className="mx-3 w-auto" />

      {}
      <div className="flex flex-col gap-1 px-2 py-3">
        {settingsItems.map(renderItem)}

        <NotificationSwitch className="gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground" />

        {canInstall && (
          <button
            type="button"
            onClick={install}
            className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <Download className="size-4 shrink-0" />Install app
          </button>
        )}

        <Link
          href="/help"
          className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <CircleHelp className="size-4 shrink-0" />Help
        </Link>

        <div className="mt-1 flex items-center gap-2 rounded-md px-2.5 py-1.5">
          <Link href={nav.settings.href} title="Your account" className="group flex min-w-0 flex-1 items-center gap-2">
            <Avatar className="size-7 shrink-0">
              <AvatarImage src={user.image ?? undefined} alt="" />
              <AvatarFallback className="text-sm font-semibold">{getInitials(user.name || user.email)}</AvatarFallback>
            </Avatar>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold text-sidebar-foreground group-hover:text-primary">{user.name}</span>
              <span className="truncate text-[10px] text-muted-foreground">{user.email}</span>
            </span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="size-6 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer transition-colors"
            onClick={() => setShowLogoutModal(true)}
            aria-label="Sign out"
          >
            <LogOut className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <motion.aside
        initial={{ x: -20, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
        className="hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-sidebar lg:flex"
      >
        {sidebarContent}
      </motion.aside>

      {/* Production Logout Confirmation Modal */}
      <LogoutConfirmationModal
        open={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        user={user}
      />
    </>
  );
}
