"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, CalendarClock, CornerUpRight, MoreHorizontal, Pencil, Trash2, TriangleAlert, UserPlus } from "lucide-react";
import { LocalTime } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { PointText } from "./point-text";
import { hasOwner, isUnproven, isWithoutOwner, MOVE_TARGETS, type MinutesItem } from "@/lib/minutes/sections";
import type { MinutesEditor } from "./use-minutes-items";

export type PointMark = "dot" | "number" | "box" | "none";

interface PointLineProps {
  item: MinutesItem;
  mark: PointMark;
  number: number;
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
export function PointLine({ item, mark, number, isFirst, isLast, people, editor }: PointLineProps) {
  const [editing, setEditing] = useState<FormField | null>(null);
  const { place, text, ownerName, dueDate, dueText, saidAt } = item;
  const label = text.split("\n")[0]; // For screen readers, without the list below it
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
  const isInTable = place === "ACTION";
  // Not everything that is open has somebody who clears it up, so a final MOM does not complain about it
  const showsOwner = hasOwner(place) && (isInTable || canEdit || ownerName !== null);
  const hasChips = saidAt !== null || needsProof || showsOwner;
  const canMove = MOVE_TARGETS.some((section) => section.place === place) || place === "NOTE";

  return (
    <li id={`point-${item.id}`} tabIndex={-1} className="flex scroll-m-24 items-start gap-1 rounded-xl py-2 pl-3 pr-1 outline-none transition-colors hover:bg-muted/40 focus:bg-amber-500/10">
      {mark === "box" ? (
        <label className={cn("-ml-2 -mt-1 flex size-8 shrink-0 items-center justify-center pointer-coarse:size-10", canEdit && "cursor-pointer")}>
          <Checkbox checked={item.isDone} disabled={!canEdit} onCheckedChange={() => void editor?.change(item, { ...item, isDone: !item.isDone })} aria-label={`Done: ${label}`} className="disabled:opacity-100" />
        </label>
      ) : (
        mark !== "none" && (
          <span aria-hidden className="w-7 shrink-0 text-sm leading-6 tabular-nums text-muted-foreground">{mark === "number" ? `${number}.` : "•"}</span>
        )
      )}
      {/* On wide screens, work to do is a table: owner and due date have columns of their own */}
      <div className={cn("min-w-0 flex-1 space-y-2", isInTable && "@xl/section:grid @xl/section:grid-cols-[minmax(0,1fr)_9rem_8rem] @xl/section:gap-x-3 @xl/section:gap-y-2 @xl/section:space-y-0")}>
        <div
          onClick={() => {
            // A click changes the line, but marking words to copy them does not
            if (canEdit && window.getSelection()?.isCollapsed !== false) setEditing("text");
          }}
          className={cn("min-w-0 text-sm leading-6 text-foreground wrap-anywhere", canEdit && "cursor-text")}
        >
          <PointText text={text} place={place} />
        </div>
        {hasChips && (
          <div className={cn("flex flex-wrap items-center gap-2", isInTable && "@xl/section:contents")}>
            {showsOwner && (
              <div className={cn("min-w-0 max-w-full", isInTable && "@xl/section:col-start-2 @xl/section:row-start-1")}>
                {ownerName ? (
                  <span className={cn(CHIP, "h-auto min-h-7 rounded-2xl border-border bg-background py-1 text-foreground pointer-coarse:h-auto pointer-coarse:min-h-9")}><span className="min-w-0 wrap-anywhere">{ownerName}</span></span>
                ) : canEdit ? (
                  <button type="button" onClick={() => setEditing("owner")} className={cn(chipButton, AMBER, "border-dashed hover:bg-amber-500/20")}>
                    <UserPlus className="size-3.5" /> Add owner
                  </button>
                ) : (
                  <span className={cn(CHIP, AMBER)}>Owner not named</span>
                )}
              </div>
            )}
            {(dueDate || dueText) && (
              <p className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-foreground @xl/section:col-start-3 @xl/section:row-start-1 @xl/section:pt-1">
                <CalendarClock aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 wrap-anywhere">
                  {dueDate && <LocalTime>{formatDueDate(dueDate)}</LocalTime>}
                  {dueDate && dueText && ", "}
                  {dueText}
                </span>
              </p>
            )}
            {(saidAt !== null || needsProof) && (
              <div className={cn("flex flex-wrap items-center gap-2", isInTable && "@xl/section:col-start-1 @xl/section:row-start-2")}>
                {saidAt !== null && <PlayMoment seconds={saidAt} text={label} />}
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
        )}
      </div>

      {editor && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Options for: ${label}`} className="shrink-0 text-muted-foreground hover:text-foreground pointer-coarse:size-10">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 pointer-coarse:[&_[role=menuitem]]:min-h-11">
            <DropdownMenuItem onSelect={() => setEditing(isWithoutOwner(item) ? "owner" : "text")}><Pencil /> Edit</DropdownMenuItem>
            {canMove && place !== "ACTION" && (
              <>
                <DropdownMenuItem disabled={isFirst} onSelect={() => void editor.shift(item, -1)}><ArrowUp /> Move up</DropdownMenuItem>
                <DropdownMenuItem disabled={isLast} onSelect={() => void editor.shift(item, 1)}><ArrowDown /> Move down</DropdownMenuItem>
              </>
            )}
            {canMove && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">Move to</DropdownMenuLabel>
                {MOVE_TARGETS.filter((section) => section.place !== place).map((section) => (
                  <DropdownMenuItem key={section.place} onSelect={() => void editor.move(item, section.place)}><CornerUpRight /> {section.title}</DropdownMenuItem>
                ))}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => void editor.remove(item)}><Trash2 /> Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}
