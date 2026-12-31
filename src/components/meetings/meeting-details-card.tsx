"use client";

import { CalendarDays, Pencil, Users } from "lucide-react";
import { LocalTime } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import { formatMeetingDay, formatMeetingTime } from "@/lib/meeting-details/format";
import { getAttendees, type MeetingDetails } from "@/lib/meeting-details/types";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { pluralize } from "@/lib/utils";

interface MeetingDetailsCardProps {
  details: MeetingDetails;
  durationSeconds: number;
  /** Without it, the card can only be read. */
  onEdit?: () => void;
}

/** When the meeting was and who was there, above its summary. Says what is still missing. */
export function MeetingDetailsCard({ details, durationSeconds, onEdit }: MeetingDetailsCardProps) {
  const { heldAt, speakers } = details;
  const attendees = getAttendees(details);
  const unnamed = speakers.filter(({ name }) => isDefaultSpeakerName(name)).length;
  // One voice in the background can stay without a name
  const isIncomplete = heldAt === null || (unnamed > 0 && unnamed === speakers.length);

  return (
    <section aria-label="Meeting details" className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
      <div className="min-w-0 flex-1 space-y-3 text-sm leading-5">
        <div className="flex gap-2.5">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
          {heldAt ? (
            <div className="min-w-0">
              <p className="font-semibold text-foreground"><LocalTime>{formatMeetingDay(heldAt)}</LocalTime></p>
              <p className="text-muted-foreground"><LocalTime>{formatMeetingTime(heldAt, durationSeconds)}</LocalTime></p>
            </div>
          ) : (
            <p className="text-muted-foreground">Date of the meeting not set</p>
          )}
        </div>
        <div className="flex gap-2.5">
          <Users className="mt-0.5 size-4 shrink-0 text-primary" />
          <div className="min-w-0 wrap-anywhere">
            {attendees.length > 0 && (
              <p className="text-foreground">
                {attendees.map(({ name, company }, index) => (
                  <span key={name}>
                    {index > 0 && ", "}
                    {name}
                    {company && <span className="text-muted-foreground"> ({company})</span>}
                  </span>
                ))}
              </p>
            )}
            {unnamed > 0 && (
              <p className="text-muted-foreground">
                {pluralize(unnamed, "speaker")} without a name
              </p>
            )}
            {attendees.length === 0 && unnamed === 0 && <p className="text-muted-foreground">Nobody entered yet</p>}
          </div>
        </div>
      </div>
      {onEdit && (
        <Button type="button" variant={isIncomplete ? "default" : "outline"} size="sm" onClick={onEdit} className="h-9 shrink-0 md:h-8">
          <Pencil className="size-3.5" /> {isIncomplete ? "Add details" : "Edit"}
        </Button>
      )}
    </section>
  );
}
