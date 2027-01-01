"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { LocalTime } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import { formatMeetingDay, formatMeetingTime } from "@/lib/meeting-details/format";
import type { MinutesFactsData } from "@/lib/minutes/record";
import type { MinutesItem } from "@/lib/minutes/sections";
import type { MinutesPlace } from "@/lib/minutes/types";
import { formatDurationHuman } from "@/lib/time-utils";
import { pluralize } from "@/lib/utils";
import { PointForm } from "./point-form";
import { PointList } from "./point-list";
import type { MinutesEditor } from "./use-minutes-items";

interface MinutesFactsProps {
  facts: MinutesFactsData;
  /** Only there once the MOM was written. */
  purpose?: MinutesItem[];
  project?: MinutesItem[];
  editor?: MinutesEditor | null;
  /** Without it, what belongs to the meeting can only be read. */
  onEdit?: () => void;
}

/** The table "Meeting details". Most of it belongs to the meeting, so it is changed there. */
export function MinutesFacts({ facts, purpose, project, editor = null, onEdit }: MinutesFactsProps) {
  const { heldAt, durationSeconds, mode, timeZone, attendees, unnamed } = facts;
  return (
    <section aria-label="Meeting details" className="@container/section rounded-2xl border border-border bg-card p-3 sm:p-4">
      <div className="flex items-center gap-3 py-1 pl-3">
        <h2 className="min-w-0 flex-1 text-base font-semibold text-foreground">Meeting details</h2>
        {onEdit && (
          <Button type="button" variant="outline" size="sm" aria-label="Edit the meeting details" onClick={onEdit} className="h-10 shrink-0 md:h-8">
            <Pencil className="size-3.5" /> Edit
          </Button>
        )}
      </div>
      <dl className="mt-2 grid overflow-hidden rounded-xl border border-border text-sm">
        <Fact name="Date and time">
          {heldAt ? (
            <LocalTime>{`${formatMeetingDay(heldAt, undefined, timeZone)}, ${formatMeetingTime(heldAt, durationSeconds, undefined, timeZone)}`}</LocalTime>
          ) : (
            <Missing>Not entered</Missing>
          )}
        </Fact>
        <Fact name="Mode / length">
          {mode ?? (onEdit ? <Missing>Mode not entered</Missing> : null)}
          {(mode || onEdit) && ", "}
          {formatDurationHuman(durationSeconds)}
        </Fact>
        <Fact name="Attendees">
          {attendees.map(({ name, company }, index) => (
            <span key={name}>
              {index > 0 && ", "}
              {name}
              {company && <span className="text-muted-foreground"> ({company})</span>}
            </span>
          ))}
          {unnamed > 0 && (
            <>
              {attendees.length > 0 && ", "}
              <Missing>{pluralize(unnamed, "speaker")} without a name</Missing>
            </>
          )}
          {attendees.length === 0 && unnamed === 0 && <Missing>Not entered</Missing>}
        </Fact>
        {purpose && <WrittenFact name="Purpose" place="AGENDA" items={purpose} editor={editor} />}
        {project && <WrittenFact name="Project" place="PROJECT" items={project} editor={editor} />}
      </dl>
    </section>
  );
}

const ROW = "grid border-b border-border last:border-b-0 @xl/section:grid-cols-[11rem_minmax(0,1fr)]";
const NAME = "px-3 pt-2.5 font-medium text-muted-foreground @xl/section:bg-muted/40 @xl/section:py-2.5 @xl/section:text-foreground";

const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div className={ROW}>
    <dt className={NAME}>{name}</dt>
    <dd className="px-3 pb-2.5 pt-0.5 leading-6 text-foreground wrap-anywhere @xl/section:py-2">{children}</dd>
  </div>
);

interface WrittenFactProps {
  name: string;
  place: MinutesPlace;
  items: MinutesItem[];
  editor: MinutesEditor | null;
}

/** One that the AI writes, and that is changed in place. */
function WrittenFact({ name, place, items, editor }: WrittenFactProps) {
  const [isAdding, setIsAdding] = useState(false);
  if (items.length === 0 && !editor) return null;
  return (
    <div className={ROW}>
      <dt className={NAME}>{name}</dt>
      <dd className="min-w-0">
        {items.length > 0 ? (
          <PointList items={items} mark="none" people={[]} editor={editor} />
        ) : editor && isAdding ? (
          <div className="p-2">
            <PointForm
              place={place}
              people={[]}
              onSave={async (values) => {
                const isSaved = await editor.add(place, values);
                if (isSaved) setIsAdding(false);
                return isSaved;
              }}
              onClose={() => setIsAdding(false)}
            />
          </div>
        ) : (
          <Button variant="ghost" size="sm" aria-label={`Add to ${name}`} onClick={() => setIsAdding(true)} className="my-0.5 h-10 text-muted-foreground md:h-8">
            <Plus /> Add
          </Button>
        )}
      </dd>
    </div>
  );
}

const Missing = ({ children }: { children: React.ReactNode }) => <span className="text-amber-700 dark:text-amber-400">{children}</span>;
