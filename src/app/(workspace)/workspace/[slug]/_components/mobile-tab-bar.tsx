"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Menu } from "lucide-react";
import { useMobileMenu } from "@/components/providers/mobile-menu-provider";
import { useTextFieldFocused } from "@/hooks/use-text-field-focused";
import { EditorsOnly } from "@/components/shared/editors-only";
import { cn } from "@/lib/utils";
import { getWorkspaceNav, isNavItemActive, type NavItem } from "./workspace-nav";

const TAB_CLASS = "relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors";

/** Slides between tabs behind the active icon. */
function ActivePill() {
  return (
    <motion.span
      layoutId="active-tab"
      transition={{ type: "spring", stiffness: 480, damping: 36 }}
      className="absolute inset-0 rounded-full bg-primary/12"
    />
  );
}

function Tab({ item, isActive }: { item: NavItem; isActive: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      className={cn(TAB_CLASS, isActive ? "text-primary" : "text-muted-foreground active:text-foreground")}
    >
      <motion.span whileTap={{ scale: 0.86 }} className="relative flex h-7 w-14 items-center justify-center">
        {isActive && <ActivePill />}
        <Icon className="relative size-5" />
      </motion.span>
      <span className="truncate">{item.shortLabel}</span>
    </Link>
  );
}

/** Main navigation on phones and tablets, where the sidebar does not fit. */
export function MobileTabBar({ workspaceSlug }: { workspaceSlug: string }) {
  const pathname = usePathname();
  const { isOpen, setIsOpen } = useMobileMenu();
  const isTyping = useTextFieldFocused();

  const nav = getWorkspaceNav(workspaceSlug);
  const isMeetingOpen = pathname.startsWith(`${nav.meetings.href}/`); // The player takes this space
  if (isMeetingOpen || isTyping) return null;

  const isNewActive = isNavItemActive(pathname, nav.upload);
  const tabs = [nav.home, nav.meetings, nav.askAi];
  const isElsewhere = !isNewActive && !tabs.some((item) => isNavItemActive(pathname, item));

  const renderTab = (item: NavItem) => <Tab key={item.href} item={item} isActive={isNavItemActive(pathname, item)} />;

  return (
    <nav aria-label="Main" className="z-30 shrink-0 border-t border-border bg-background/95 px-safe pb-safe backdrop-blur-md lg:hidden">
      <div className="mx-auto flex h-16 max-w-lg items-center px-1">
        {renderTab(nav.home)}
        {renderTab(nav.meetings)}

        <EditorsOnly>
          <Link
            href={nav.upload.href}
            aria-label="New recording"
            aria-current={isNewActive ? "page" : undefined}
            className="flex h-full flex-1 items-center justify-center"
          >
            <motion.span
              whileTap={{ scale: 0.88 }}
              transition={{ type: "spring", stiffness: 500, damping: 22 }}
              className={cn(
                "flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-indigo-600 via-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-600/30",
                isNewActive && "ring-2 ring-primary/40 ring-offset-2 ring-offset-background",
              )}
            >
              <nav.upload.icon className="size-6" />
            </motion.span>
          </Link>
        </EditorsOnly>

        {renderTab(nav.askAi)}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(true)}
          className={cn(TAB_CLASS, isElsewhere ? "text-primary" : "text-muted-foreground active:text-foreground")}
        >
          <motion.span whileTap={{ scale: 0.86 }} className="relative flex h-7 w-14 items-center justify-center">
            {isElsewhere && <ActivePill />}
            <Menu className="relative size-5" />
          </motion.span>
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}
