"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PointForm } from "./point-form";
import { PointLine } from "./point-line";
import { SectionNumber } from "./section-number";
import type { MinutesItem, MinutesSectionInfo } from "@/lib/minutes/sections";
import type { MinutesEditor } from "./use-minutes-items";

interface MinutesSectionProps {
  section: MinutesSectionInfo;
  items: MinutesItem[];
  people: string[];
  /** Null when it can only be read. */
  editor: MinutesEditor | null;
}

export function MinutesSection({ section: { place, number, title, about }, items, people, editor }: MinutesSectionProps) {
  const [isAdding, setIsAdding] = useState(false);

  return (
    <section aria-label={title} className="@container/section rounded-2xl border border-border bg-card p-3 sm:p-4">
      <div className="flex items-center gap-3 py-1 pl-2">
        <SectionNumber>{number}</SectionNumber>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground">{about}</p>
        </div>
        {editor && !isAdding && (
          <Button variant="ghost" size="sm" aria-label={`Add to ${title}`} onClick={() => setIsAdding(true)} className="h-10 text-muted-foreground md:h-8">
            <Plus /> Add
          </Button>
        )}
      </div>

      {items.length > 0 ? (
        <ul className="mt-2 space-y-0.5">
          {items.map((item, index) => (
            <PointLine
              key={item.id}
              item={item}
              isFirst={index === 0}
              isLast={index === items.length - 1}
              people={people}
              editor={item.id.startsWith("new-") ? null : editor}
            />
          ))}
        </ul>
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
