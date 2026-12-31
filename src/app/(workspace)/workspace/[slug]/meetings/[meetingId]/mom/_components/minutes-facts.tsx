"use client";

import { Pencil } from "lucide-react";
import { LocalTime } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import { formatMeetingDay, formatMeetingTime } from "@/lib/meeting-details/format";
import { getAttendees, type MeetingDetails } from "@/lib/meeting-details/types";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import { pluralize } from "@/lib/utils";
import { SectionNumber } from "./section-number";

interface MinutesFactsProps {
  details: MeetingDetails;
  durationSeconds: number;
  /** Without it, they can only be read. */
  onEdit?: () => void;
}

export const countUnnamed = ({ speakers }: MeetingDetails) => speakers.filter(({ name }) => isDefaultSpeakerName(name)).length;

/** Points 1 to 3 of the MOM. They belong to the meeting, so they are changed there. */
export function MinutesFacts({ details, durationSeconds, onEdit }: MinutesFactsProps) {
  const { heldAt } = details;
  const attendees = getAttendees(details);
  const unnamed = countUnnamed(details);

  return (
    <section aria-label="Date, time and attendees" className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5 sm:gap-6 sm:p-6">
      <dl className="grid min-w-0 flex-1 gap-x-8 gap-y-5 @2xl/page:grid-cols-[auto_auto_minmax(0,1fr)]">
        <Fact number={1} name="Date">{heldAt ? <LocalTime>{formatMeetingDay(heldAt)}</LocalTime> : <Missing>Not entered</Missing>}</Fact>
        <Fact number={2} name="Time">{heldAt ? <LocalTime>{formatMeetingTime(heldAt, durationSeconds)}</LocalTime> : <Missing>Not entered</Missing>}</Fact>
        <Fact number={3} name="Attendees">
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
      </dl>
      {onEdit && (
        <Button type="button" variant="outline" size="sm" onClick={onEdit} className="h-9 shrink-0 md:h-8">
          <Pencil className="size-3.5" /> Edit
        </Button>
      )}
    </section>
  );
}

function Fact({ number, name, children }: { number: number; name: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-3">
      <SectionNumber>{number}</SectionNumber>
      <div className="min-w-0">
        <dt className="text-xs font-medium leading-5 text-muted-foreground">{name}</dt>
        <dd className="text-sm font-medium leading-6 text-foreground wrap-anywhere">{children}</dd>
      </div>
    </div>
  );
}

const Missing = ({ children }: { children: React.ReactNode }) => <span className="text-amber-700 dark:text-amber-400">{children}</span>;
