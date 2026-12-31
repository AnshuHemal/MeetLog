"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, CalendarClock, CornerUpRight, MoreHorizontal, Pencil, Trash2, TriangleAlert, UserPlus } from "lucide-react";
import { LocalTime } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PlayMoment } from "./moment-player";
import { PointForm, type FormField } from "./point-form";
import { hasOwner, isUnproven, isWithoutOwner, SECTIONS, type MinutesItem } from "@/lib/minutes/sections";
import type { MinutesEditor } from "./use-minutes-items";

interface PointLineProps {
  item: MinutesItem;
  isFirst: boolean;
  isLast: boolean;
  people: string[];
  /** Null when it can only be read. */
  editor: MinutesEditor | null;
}

const AMBER = "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
const CHIP = "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium pointer-coarse:h-9 pointer-coarse:px-3";

/** The full date. "Tomorrow" would be wrong for whoever reads the MOM next week. */
const formatDueDate = (day: string) => new Date(day).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** One line of the MOM: what was said, where, and who takes care of it. */
export function PointLine({ item, isFirst, isLast, people, editor }: PointLineProps) {
  const [editing, setEditing] = useState<FormField | null>(null);
  const { place, text, ownerName, dueDate, saidAt } = item;
  const canEdit = editor !== null;
  const needsProof = isUnproven(item);

  if (editor && editing) {
    return (
      <li>
        <PointForm
          place={place}
          item={item}
          focus={editing}
          hint={needsProof ? "This was not found in the recording. Save it if it is right." : undefined}
          people={people}
          onSave={(values) => editor.change(item, values)}
          onClose={() => setEditing(null)}
        />
      </li>
    );
  }

  const chipButton = cn(CHIP, "cursor-pointer outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50");
  const hasChips = saidAt !== null || needsProof || hasOwner(place);

  return (
    <li id={`point-${item.id}`} tabIndex={-1} className="flex scroll-m-24 items-start gap-1 rounded-xl py-2.5 pl-3 pr-1 outline-none transition-colors hover:bg-muted/40 focus:bg-amber-500/10">
      <div className="min-w-0 flex-1 space-y-2">
        <p
          onClick={() => {
            // A click changes the line, but marking words to copy them does not
            if (canEdit && window.getSelection()?.isCollapsed !== false) setEditing("text");
          }}
          className={cn("whitespace-pre-line text-sm leading-6 text-foreground wrap-anywhere", canEdit && "cursor-text")}
        >
          {text}
        </p>
        {hasChips && (
          <div className="flex flex-wrap items-center gap-2">
            {hasOwner(place) &&
              (ownerName ? (
                <span className={cn(CHIP, "border-border bg-background text-foreground")}><span className="truncate">{ownerName}</span></span>
              ) : canEdit ? (
                <button type="button" onClick={() => setEditing("owner")} className={cn(chipButton, AMBER, "border-dashed hover:bg-amber-500/20")}>
                  <UserPlus className="size-3.5" /> Add owner
                </button>
              ) : (
                <span className={cn(CHIP, AMBER)}>Owner not named</span>
              ))}
            {dueDate && (
              <span className={cn(CHIP, "border-border bg-background text-foreground")}>
                <CalendarClock className="size-3.5 text-muted-foreground" /> <LocalTime>{formatDueDate(dueDate)}</LocalTime>
              </span>
            )}
            {saidAt !== null && <PlayMoment seconds={saidAt} text={text} />}
            {needsProof &&
              (canEdit ? (
                <button type="button" onClick={() => setEditing("text")} className={cn(chipButton, AMBER, "hover:bg-amber-500/20")}>
                  <TriangleAlert className="size-3.5" /> Please check
                </button>
              ) : (
                <span className={cn(CHIP, AMBER)}><TriangleAlert className="size-3.5" /> Not found in the recording</span>
              ))}
          </div>
        )}
      </div>

      {editor && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Options for: ${text}`} className="shrink-0 text-muted-foreground hover:text-foreground pointer-coarse:size-10">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 pointer-coarse:[&_[role=menuitem]]:min-h-11">
            <DropdownMenuItem onSelect={() => setEditing(isWithoutOwner(item) ? "owner" : "text")}><Pencil /> Edit</DropdownMenuItem>
            {place !== "ACTION" && (
              <>
                <DropdownMenuItem disabled={isFirst} onSelect={() => void editor.shift(item, -1)}><ArrowUp /> Move up</DropdownMenuItem>
                <DropdownMenuItem disabled={isLast} onSelect={() => void editor.shift(item, 1)}><ArrowDown /> Move down</DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Move to</DropdownMenuLabel>
            {SECTIONS.filter((section) => section.place !== place).map((section) => (
              <DropdownMenuItem key={section.place} onSelect={() => void editor.move(item, section.place)}><CornerUpRight /> {section.title}</DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => void editor.remove(item)}><Trash2 /> Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}
