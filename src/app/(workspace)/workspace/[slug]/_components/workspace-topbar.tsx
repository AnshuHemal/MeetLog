"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Keyboard, Search } from "lucide-react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { useWorkspaceSafe } from "@/components/providers/workspace-provider";
import { cn } from "@/lib/utils";

const SEGMENT_LABELS: Record<string, string> = {
  settings: "Settings",
  upload: "Upload Meeting",
  meetings: "Meetings",
  provisioner: "Key Provisioner",
};

function derivePageTitle(pathname: string, slug: string): string {
  const base = `/workspace/${slug}`;
  const rest = pathname.replace(base, "").replace(/^\//, "");
  if (!rest) return "Home";
  const firstSegment = rest.split("/")[0];
  return SEGMENT_LABELS[firstSegment] ?? firstSegment;
}

/** Runs a keyboard shortcut that GlobalShortcutsProvider listens for. */
function pressShortcut(init: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
}

interface WorkspaceTopbarProps {
  workspaceName: string;
  workspaceSlug: string;
  pageTitle?: string;
  /** Shows a back button on phones, where the installed app has no browser buttons. */
  backHref?: string;
  /** Next to the title, such as a button to change it. */
  titleAction?: React.ReactNode;
  className?: string;
}

export function WorkspaceTopbar({ workspaceName, workspaceSlug, pageTitle, backHref, titleAction, className }: WorkspaceTopbarProps) {
  const pathname = usePathname();
  const title = pageTitle ?? derivePageTitle(pathname, workspaceSlug);
  const name = useWorkspaceSafe()?.workspaceName ?? workspaceName;
  const homeHref = `/workspace/${workspaceSlug}`;

  return (
    <header className={cn("sticky top-0 z-40 shrink-0 border-b border-border bg-background/95 pt-safe backdrop-blur-sm", className)}>
      <div className="flex h-14 items-center justify-between gap-2 px-4">
        {/* Phones and tablets */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:hidden">
          {backHref ? (
            <Button variant="ghost" size="icon" asChild className="-ml-2 size-10 shrink-0">
              <Link href={backHref} aria-label="Back">
                <ChevronLeft className="size-5" />
              </Link>
            </Button>
          ) : (
            <Link
              href={homeHref}
              aria-label={`${name} home`}
              className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-sm font-bold text-primary"
            >
              {name.charAt(0).toUpperCase()}
            </Link>
          )}
          <div className="min-w-0">
            <p className="truncate text-[11px] leading-tight text-muted-foreground">{name}</p>
            <p className="truncate text-[15px] font-semibold leading-tight text-foreground">{title}</p>
          </div>
          {titleAction}
        </div>

        {/* Desktop */}
        <nav className="hidden min-w-0 items-center gap-1.5 text-sm lg:flex" aria-label="Breadcrumb">
          <Link href={homeHref} className="shrink-0 font-medium text-muted-foreground transition-colors hover:text-foreground">
            {name}
          </Link>
          {title !== "Home" && (
            <>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate font-medium text-foreground">{title}</span>
              {titleAction}
            </>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Search"
            className="size-10 text-muted-foreground sm:hidden"
            onClick={() => pressShortcut({ key: "k", ctrlKey: true })}
          >
            <Search className="size-4.5" />
          </Button>
          <Button
            variant="outline"
            className="relative hidden h-8 w-40 cursor-pointer justify-start rounded-lg bg-muted/40 px-3 pr-12 text-xs font-medium text-muted-foreground transition-all hover:bg-muted/80 sm:flex"
            onClick={() => pressShortcut({ key: "k", ctrlKey: true })}
          >
            <Search className="mr-1.5 size-3.5" />
            <span>Search...</span>
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 flex h-5 -translate-y-1/2 select-none items-center gap-0.5 rounded border border-border bg-background px-1.5 font-mono text-[9px] font-bold text-muted-foreground">
              <span>⌘</span>K
            </kbd>
          </Button>

          <div className="hidden h-4 w-px bg-border sm:block" aria-hidden />

          <Button
            variant="ghost"
            size="icon"
            className="hidden size-8 text-muted-foreground hover:text-foreground lg:flex"
            aria-label="Keyboard shortcuts (?)"
            title="Keyboard shortcuts (?)"
            onClick={() => pressShortcut({ key: "?" })}
          >
            <Keyboard className="size-4" />
          </Button>

          {/* On small phones the theme is in the "More" menu */}
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  );
}
