"use client";

import { CalendarDays, CircleCheck, TriangleAlert, UserPlus, Users, type LucideIcon } from "lucide-react";
import type { MeetingDetails } from "@/lib/meeting-details/types";
import { pluralize } from "@/lib/utils";
import { countUnnamed } from "./minutes-facts";
import { isUnproven, isWithoutOwner, type MinutesItem } from "./sections";

interface MinutesChecklistProps {
  details: MeetingDetails;
  items: MinutesItem[];
  onEditDetails: () => void;
}

/** What is still missing before the MOM can go out. Each entry leads to the place. */
export function MinutesChecklist({ details, items, onEditDetails }: MinutesChecklistProps) {
  const unnamed = countUnnamed(details);
  const withoutOwner = items.filter(isWithoutOwner);
  const unproven = items.filter(isUnproven);

  const missing: { icon: LucideIcon; text: string; onClick: () => void }[] = [];
  if (!details.heldAt) missing.push({ icon: CalendarDays, text: "Date and time", onClick: onEditDetails });
  if (unnamed > 0) missing.push({ icon: Users, text: `${pluralize(unnamed, "speaker")} without a name`, onClick: onEditDetails });
  if (withoutOwner.length > 0) missing.push({ icon: UserPlus, text: `${pluralize(withoutOwner.length, "point")} without an owner`, onClick: () => showItem(withoutOwner[0]) });
  if (unproven.length > 0) missing.push({ icon: TriangleAlert, text: `${pluralize(unproven.length, "point")} to check`, onClick: () => showItem(unproven[0]) });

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
      {missing.map(({ icon: Icon, text, onClick }) => (
        <button
          key={text}
          type="button"
          onClick={onClick}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-medium text-amber-800 outline-none transition-colors hover:bg-amber-500/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10 dark:text-amber-300"
        >
          <Icon className="size-3.5" /> {text}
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
