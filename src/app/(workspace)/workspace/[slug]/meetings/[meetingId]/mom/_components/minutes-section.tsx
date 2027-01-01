"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MinutesItem, MinutesSectionInfo } from "@/lib/minutes/sections";
import type { MinutesPlace } from "@/lib/minutes/types";
import { cn } from "@/lib/utils";
import { PointForm } from "./point-form";
import type { PointMark } from "./point-line";
import { PointList } from "./point-list";
import type { MinutesEditor } from "./use-minutes-items";

interface MinutesSectionProps {
  section: MinutesSectionInfo;
  items: MinutesItem[];
  people: string[];
  /** Null when it can only be read. */
  editor: MinutesEditor | null;
}

const MARKS: Partial<Record<MinutesPlace, PointMark>> = { CONCLUSION: "number", ACTION: "number", CHECKLIST: "box", SUMMARY: "none" };

export function MinutesSection({ section: { place, title, about }, items, people, editor }: MinutesSectionProps) {
  const [isAdding, setIsAdding] = useState(false);
  const canAdd = editor !== null && !isAdding && (place !== "SUMMARY" || items.length === 0);

  return (
    <section aria-label={title} className="@container/section rounded-2xl border border-border bg-card p-3 sm:p-4">
      <div className="flex items-center gap-3 py-1 pl-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {editor && <p className="text-xs text-muted-foreground">{about}</p>}
        </div>
        {canAdd && (
          <Button variant="ghost" size="sm" aria-label={`Add to ${title}`} onClick={() => setIsAdding(true)} className="h-10 text-muted-foreground md:h-8">
            <Plus /> Add
          </Button>
        )}
      </div>

      {items.length > 0 ? (
        <div className="mt-2">
          {place === "ACTION" && (
            <div aria-hidden className={cn("hidden gap-3 border-b border-border pb-2 pl-11 text-xs font-medium text-muted-foreground @xl/section:grid @xl/section:grid-cols-[minmax(0,1fr)_9rem_8rem]", editor ? "pr-10" : "pr-1")}>
              <span>Action</span>
              <span>Owner</span>
              <span>Due</span>
            </div>
          )}
          <PointList items={items} mark={MARKS[place] ?? "dot"} people={people} editor={editor} />
        </div>
      ) : (
        !isAdding && <p className="px-3 pb-2 pt-3 text-sm text-muted-foreground">None</p>
      )}
      {editor && isAdding && (
        <div className="mt-2">
          <PointForm place={place} people={people} onSave={(values) => editor.add(place, values)} onClose={() => setIsAdding(false)} />
        </div>
      )}
    </section>
  );
}
