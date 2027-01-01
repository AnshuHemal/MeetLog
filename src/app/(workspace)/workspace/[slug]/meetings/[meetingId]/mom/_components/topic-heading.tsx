"use client";

import { useState } from "react";
import { List, ListOrdered, MoreHorizontal, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NO_TOPIC } from "@/lib/minutes/sections";
import { MAX_TOPIC_LENGTH } from "@/lib/minutes/types";
import { cn } from "@/lib/utils";
import type { MinutesEditor } from "./use-minutes-items";

interface TopicHeadingProps {
  topic: string | null;
  /** The heading below it. Without one, this is the main heading. */
  subtopic?: string | null;
  /** Whether the points directly below it have numbers. Null when there are none. */
  isNumbered: boolean | null;
  editor: MinutesEditor | null;
}

/** A heading of "Topics". A change is for all points below it. */
export function TopicHeading({ topic, subtopic = null, isNumbered, editor }: TopicHeadingProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const name = subtopic ?? topic ?? NO_TOPIC;
  const Heading = subtopic === null ? "h2" : "h3";

  if (editor && isRenaming) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const typed = String(new FormData(event.currentTarget).get("name")).trim();
          setIsRenaming(false);
          if (typed && typed !== name) void editor.changeHeading({ topic, subtopic }, { name: typed });
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setIsRenaming(false);
        }}
        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
      >
        <Input name="name" aria-label="Heading" autoFocus defaultValue={name} maxLength={MAX_TOPIC_LENGTH} autoComplete="off" className="h-10 min-w-0 flex-1 basis-40 text-base md:h-8 md:text-sm" />
        <Button type="button" variant="ghost" size="sm" onClick={() => setIsRenaming(false)} className="h-10 md:h-8">Cancel</Button>
        <Button type="submit" size="sm" className="h-10 md:h-8">Save</Button>
      </form>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Heading className={cn("min-w-0 font-semibold text-foreground wrap-anywhere", subtopic === null ? "text-base" : "text-sm")}>{name}</Heading>
      {editor && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Options for the heading: ${name}`} className="shrink-0 text-muted-foreground hover:text-foreground pointer-coarse:size-10">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48 pointer-coarse:[&_[role=menuitem]]:min-h-11">
            <DropdownMenuItem onSelect={() => setIsRenaming(true)}><Pencil /> Rename</DropdownMenuItem>
            {isNumbered !== null && (
              <DropdownMenuItem onSelect={() => void editor.changeHeading({ topic, subtopic }, { isNumbered: !isNumbered })}>
                {isNumbered ? <List /> : <ListOrdered />} {isNumbered ? "Show dots" : "Show numbers"}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
