import Link from "next/link";
import { ChevronRight, ClipboardList } from "lucide-react";

export type MinutesStatus = "none" | "draft" | "final";

const ABOUT: Record<MinutesStatus, string> = {
  none: "Minutes with decisions, open points and who does what",
  draft: "Draft, to check and correct",
  final: "Final, ready to download",
};

/** The way from a meeting to its MOM. */
export function MinutesLink({ href, status }: { href: string; status: MinutesStatus }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 outline-none transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <ClipboardList className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{status === "none" ? "Create MOM" : "Open MOM"}</span>
        <span className="block text-xs text-muted-foreground">{ABOUT[status]}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
