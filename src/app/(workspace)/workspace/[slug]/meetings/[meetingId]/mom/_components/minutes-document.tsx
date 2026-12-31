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
import type { MeetingDetails } from "@/lib/meeting-details/types";
import { toFacts, toRecord } from "@/lib/minutes/record";
import type { Minutes } from "@/lib/minutes/types";
import type { Task } from "@/lib/tasks/types";
import { DownloadMenu } from "./download-menu";
import { FinalizeButton } from "./finalize-button";
import { getMissing, MinutesChecklist } from "./minutes-checklist";
import { MinutesFacts } from "./minutes-facts";
import { MinutesHeader } from "./minutes-header";
import type { MinutesMeeting } from "./minutes-page";
import { MinutesSections } from "./minutes-sections";
import { useMinutesItems } from "./use-minutes-items";
import { useStartDraft } from "./use-start-draft";
import { formatStamp, VersionsMenu } from "./versions-menu";

interface MinutesDocumentProps {
  meeting: MinutesMeeting;
  details: MeetingDetails;
  tasks: Task[];
  minutes: Minutes;
  draftedAt: string;
  canEdit: boolean;
  onEditDetails: () => void;
}

/** The MOM while it is being worked on. Everything can be changed in place. */
export function MinutesDocument({ meeting, details, tasks, minutes, draftedAt, canEdit, onEditDetails }: MinutesDocumentProps) {
  const { items, ...editor } = useMinutesItems(meeting.id, minutes.points, tasks);
  const [isStarting, startDraft] = useStartDraft(meeting.id);
  const [isAsking, setIsAsking] = useState(false);
  const members = useWorkspaceSafe()?.members ?? [];

  const isWriting = isStarting || minutes.isDrafting;
  const canChange = canEdit && !isWriting;
  const facts = toFacts(details, meeting.durationSeconds);
  const missing = getMissing(facts, items);
  const lastVersion = minutes.versions.at(0);
  const owners = items.flatMap(({ ownerName }) => ownerName ?? []);
  const people = [...new Set([...facts.attendees.map(({ name }) => name), ...owners, ...members.map(({ name }) => name)])];

  const getRecord = () =>
    toRecord({ title: meeting.title, durationSeconds: meeting.durationSeconds, details, items, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });

  return (
    <div className="grid gap-4 p-4 sm:gap-6 sm:p-6">
      <MinutesHeader
        title={meeting.title}
        meetingHref={meeting.href}
        actions={
          <>
            {canEdit && (
              <Button variant="outline" size="sm" disabled={isWriting} onClick={() => setIsAsking(true)} className="h-10 md:h-9">
                {isWriting ? <Loader2 className="animate-spin" /> : <RefreshCw />} {isWriting ? "Writing a new draft" : "Write again"}
              </Button>
            )}
            <VersionsMenu minutes={minutes} href={`${meeting.href}/mom`} shown={null} />
            <DownloadMenu getRecord={getRecord} version={null} />
            {canEdit && <FinalizeButton meetingId={meeting.id} missing={missing.map(({ text }) => text)} isDisabled={isWriting} />}
          </>
        }
      >
        <p>
          Minutes of Meeting, draft of <LocalTime>{formatStamp(draftedAt)}</LocalTime>
          {lastVersion && `. Opened again after version ${lastVersion.number}.`}
        </p>
      </MinutesHeader>

      {minutes.error && <p role="alert" className="text-sm text-destructive">{minutes.error}</p>}
      {canChange && <MinutesChecklist missing={missing} onEditDetails={onEditDetails} />}

      <MinutesFacts facts={facts} onEdit={canChange ? onEditDetails : undefined} />
      <MinutesSections items={items} people={people} editor={canChange ? editor : null} />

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
