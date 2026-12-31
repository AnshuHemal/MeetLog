"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, CircleHelp, Download, LogOut, Monitor, Moon, Plus, Sun } from "lucide-react";
import { useMobileMenu } from "@/components/providers/mobile-menu-provider";
import { usePwa } from "@/components/pwa/pwa-provider";
import { NotificationSwitch } from "@/components/notifications/notification-switch";
import { LogoutConfirmationModal } from "@/components/shared/logout-confirmation-modal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn, getInitials } from "@/lib/utils";
import { getWorkspaceNav, isNavItemActive, type NavItem, type ShellUser } from "./workspace-nav";

interface MobileMenuSheetProps {
  workspace: { name: string; slug: string };
  userWorkspaces: { id: string; name: string; slug: string }[];
  isAppAdmin: boolean;
  user: ShellUser;
}

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

const ROW_CLASS = "flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-medium text-foreground active:bg-muted";

/** Everything that does not fit in the tab bar. Drag it down or tap outside to close it. */
export function MobileMenuSheet({ workspace, userWorkspaces, isAppAdmin, user }: MobileMenuSheetProps) {
  const pathname = usePathname();
  const { isOpen, setIsOpen } = useMobileMenu();
  const { canInstall, install } = usePwa();
  const { theme, setTheme } = useTheme();
  const [showWorkspaces, setShowWorkspaces] = useState(false);
  const [showLogout, setShowLogout] = useState(false);

  const nav = getWorkspaceNav(workspace.slug, isAppAdmin);
  const tiles = [nav.tasks, nav.analytics, nav.search, nav.integrations, nav.vocabulary, nav.settings, nav.apiKeys].filter(
    (item): item is NavItem => item !== null,
  );

  function closeAnd(action: () => void) {
    setIsOpen(false);
    action();
  }

  return (
    <>
      <Drawer open={isOpen} onOpenChange={setIsOpen}>
        <DrawerContent className="mx-auto max-h-[88dvh]! max-w-lg rounded-t-3xl! border-border bg-card lg:hidden">
          <DrawerTitle className="sr-only">Menu</DrawerTitle>
          <DrawerDescription className="sr-only">More screens, theme and account</DrawerDescription>

          <div className="space-y-4 overflow-y-auto px-4 pb-4 pt-3">
            <section className="overflow-hidden rounded-2xl border border-border">
              <button type="button" aria-expanded={showWorkspaces} onClick={() => setShowWorkspaces((shown) => !shown)} className={ROW_CLASS}>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-bold text-primary">
                  {workspace.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{workspace.name}</span>
                <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-200", showWorkspaces && "rotate-180")} />
              </button>
              <AnimatePresence initial={false}>
                {showWorkspaces && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
                    className="overflow-hidden"
                  >
                    {userWorkspaces
                      .filter(({ slug }) => slug !== workspace.slug)
                      .map(({ id, name, slug }) => (
                        <Link key={id} href={`/workspace/${slug}`} onClick={() => setIsOpen(false)} className={cn(ROW_CLASS, "border-t border-border")}>
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-bold text-muted-foreground">
                            {name.charAt(0).toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{name}</span>
                        </Link>
                      ))}
                    <Link href="/onboarding" onClick={() => setIsOpen(false)} className={cn(ROW_CLASS, "border-t border-border text-muted-foreground")}>
                      <span className="flex size-8 shrink-0 items-center justify-center">
                        <Plus className="size-4" />
                      </span>
                      Create workspace
                    </Link>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            <motion.nav
              aria-label="More screens"
              initial="hidden"
              animate="visible"
              variants={{ visible: { transition: { staggerChildren: 0.035 } } }}
              className="grid grid-cols-3 gap-2"
            >
              {tiles.map((item) => {
                const isActive = isNavItemActive(pathname, item);
                return (
                  <motion.div key={item.href} variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }} whileTap={{ scale: 0.96 }}>
                    <Link
                      href={item.href}
                      onClick={() => setIsOpen(false)}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex h-22 flex-col items-center justify-center gap-2 rounded-2xl border px-1 text-center text-xs font-medium",
                        isActive ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-muted/30 text-foreground",
                      )}
                    >
                      <item.icon className={cn("size-5", !isActive && "text-primary")} />
                      <span className="w-full truncate">{item.shortLabel}</span>
                    </Link>
                  </motion.div>
                );
              })}
            </motion.nav>

            <div role="radiogroup" aria-label="Theme" className="flex rounded-xl border border-border bg-muted/40 p-1">
              {THEMES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={cn(
                    "relative flex h-10 flex-1 items-center justify-center gap-1.5 text-xs font-medium transition-colors",
                    theme === value ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {theme === value && (
                    <motion.span
                      layoutId="active-theme"
                      transition={{ type: "spring", stiffness: 480, damping: 36 }}
                      className="absolute inset-0 rounded-lg border border-border bg-card shadow-xs"
                    />
                  )}
                  <Icon className="relative size-4" />
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>

            <section className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              <NotificationSwitch className={ROW_CLASS} iconClassName="size-4.5 text-primary" onInstallNeeded={() => setIsOpen(false)} />
              {canInstall && (
                <button type="button" onClick={() => closeAnd(install)} className={ROW_CLASS}>
                  <Download className="size-4.5 text-primary" />
                  Install app
                </button>
              )}
              <Link href="/help" onClick={() => setIsOpen(false)} className={ROW_CLASS}>
                <CircleHelp className="size-4.5 text-primary" />
                Help
              </Link>
              <div className={cn(ROW_CLASS, "py-2 active:bg-transparent")}>
                <Avatar className="size-9 shrink-0">
                  <AvatarImage src={user.image ?? undefined} alt="" />
                  <AvatarFallback className="text-xs font-semibold">{getInitials(user.name || user.email)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{user.name}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">{user.email}</span>
                </span>
              </div>
              <button type="button" onClick={() => closeAnd(() => setShowLogout(true))} className={cn(ROW_CLASS, "text-destructive")}>
                <LogOut className="size-4.5" />
                Sign out
              </button>
            </section>
            <div className="pb-safe" />
          </div>
        </DrawerContent>
      </Drawer>

      <LogoutConfirmationModal open={showLogout} onClose={() => setShowLogout(false)} user={user} />
    </>
  );
}
