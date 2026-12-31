"use client";

import { CalendarDays, CircleCheck, TriangleAlert, UserPlus, Users, type LucideIcon } from "lucide-react";
import type { MinutesFactsData } from "@/lib/minutes/record";
import { isUnproven, isWithoutOwner, type MinutesItem } from "@/lib/minutes/sections";
import { pluralize } from "@/lib/utils";

interface Missing {
  icon: LucideIcon;
  text: string;
  /** The line to fill in. Without it, the details of the meeting. */
  item?: MinutesItem;
}

/** What should be filled in before the MOM goes out. */
export function getMissing({ heldAt, unnamed }: MinutesFactsData, items: MinutesItem[]): Missing[] {
  const withoutOwner = items.filter(isWithoutOwner);
  const unproven = items.filter(isUnproven);
  return [
    ...(heldAt ? [] : [{ icon: CalendarDays, text: "date and time" }]),
    ...(unnamed > 0 ? [{ icon: Users, text: `${pluralize(unnamed, "speaker")} without a name` }] : []),
    ...(withoutOwner.length > 0 ? [{ icon: UserPlus, text: `${pluralize(withoutOwner.length, "point")} without an owner`, item: withoutOwner[0] }] : []),
    ...(unproven.length > 0 ? [{ icon: TriangleAlert, text: `${pluralize(unproven.length, "point")} to check`, item: unproven[0] }] : []),
  ];
}

/** Each entry leads to the place where it can be filled in. */
export function MinutesChecklist({ missing, onEditDetails }: { missing: Missing[]; onEditDetails: () => void }) {
  if (missing.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> Nothing is missing. Please read it once before you send it.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="mr-1 text-sm text-muted-foreground">Still missing:</p>
      {missing.map(({ icon: Icon, text, item }) => (
        <button
          key={text}
          type="button"
          onClick={() => (item ? showItem(item) : onEditDetails())}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-medium text-amber-800 outline-none transition-colors hover:bg-amber-500/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10 dark:text-amber-300"
        >
          <Icon className="size-3.5" /> {text.charAt(0).toUpperCase() + text.slice(1)}
        </button>
      ))}
    </div>
  );
}

function showItem({ id }: MinutesItem): void {
  const line = document.getElementById(`point-${id}`);
  line?.scrollIntoView({ block: "center", behavior: "smooth" });
  line?.focus({ preventScroll: true });
}
