"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useWorkspaceSafe } from "@/components/providers/workspace-provider";
import { LocalTime } from "@/components/shared/local-time";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { getAttendees, type MeetingDetails } from "@/lib/meeting-details/types";
import type { Minutes } from "@/lib/minutes/types";
import type { Task } from "@/lib/tasks/types";
import { MinutesChecklist } from "./minutes-checklist";
import { MinutesFacts } from "./minutes-facts";
import type { MinutesMeeting } from "./minutes-page";
import { MinutesSection } from "./minutes-section";
import { BackToMeeting, useStartDraft } from "./minutes-start";
import { SECTIONS } from "./sections";
import { useMinutesItems } from "./use-minutes-items";

interface MinutesDocumentProps {
  meeting: MinutesMeeting;
  details: MeetingDetails;
  tasks: Task[];
  minutes: Minutes;
  draftedAt: string;
  canEdit: boolean;
  onEditDetails: () => void;
}

/** What was talked about on the left, what follows from it on the right. Below each other on small screens. */
const COLUMNS = [SECTIONS.slice(0, 3), SECTIONS.slice(3)];

const formatDraftDate = (date: string) => new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The MOM with its nine sections. Everything can be changed in place. */
export function MinutesDocument({ meeting, details, tasks, minutes, draftedAt, canEdit, onEditDetails }: MinutesDocumentProps) {
  const { items, ...editor } = useMinutesItems(meeting.id, minutes.points, tasks);
  const [isStarting, startDraft] = useStartDraft(meeting.id);
  const [isAsking, setIsAsking] = useState(false);
  const members = useWorkspaceSafe()?.members ?? [];

  const isWriting = isStarting || minutes.isDrafting;
  const canChange = canEdit && !isWriting;
  const owners = items.flatMap(({ ownerName }) => ownerName ?? []);
  const people = [...new Set([...getAttendees(details).map(({ name }) => name), ...owners, ...members.map(({ name }) => name)])];

  return (
    <div className="grid gap-4 p-4 sm:gap-6 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <BackToMeeting href={meeting.href} />
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground wrap-anywhere sm:text-2xl">{meeting.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Minutes of Meeting, draft of <LocalTime>{formatDraftDate(draftedAt)}</LocalTime>
          </p>
        </div>
        {canEdit && (
          <Button variant="outline" size="sm" disabled={isWriting} onClick={() => setIsAsking(true)} className="h-10 md:h-9">
            {isWriting ? <Loader2 className="animate-spin" /> : <RefreshCw />} {isWriting ? "Writing a new draft" : "Write again"}
          </Button>
        )}
      </header>

      {minutes.error && <p role="alert" className="text-sm text-destructive">{minutes.error}</p>}
      {canChange && <MinutesChecklist details={details} items={items} onEditDetails={onEditDetails} />}

      <MinutesFacts details={details} durationSeconds={meeting.durationSeconds} onEdit={canChange ? onEditDetails : undefined} />

      <div className="grid items-start gap-4 sm:gap-6 @4xl/page:grid-cols-2">
        {COLUMNS.map((sections, index) => (
          <div key={index} className="grid min-w-0 gap-4 sm:gap-6">
            {sections.map((section) => (
              <MinutesSection
                key={section.place}
                section={section}
                items={items.filter(({ place }) => place === section.place)}
                people={people}
                editor={editor}
                canEdit={canChange}
              />
            ))}
          </div>
        ))}
      </div>

      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write the MOM again?</AlertDialogTitle>
            <AlertDialogDescription>
              Points that you added or changed stay as they are. Everything else is written again, also points that you deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={startDraft}>Write again</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
