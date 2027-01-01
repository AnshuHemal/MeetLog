"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MeetingDetailsDialog, type VoiceSample } from "@/components/meetings/meeting-details-dialog";
import type { MeetingDetails } from "@/lib/meeting-details/types";
import { isDraftRunningAction } from "@/lib/minutes/actions";
import type { SentEmail } from "@/lib/minutes/email/types";
import type { MinutesRecord } from "@/lib/minutes/record";
import type { Minutes, MinutesVersionInfo, Quotes } from "@/lib/minutes/types";
import type { Task } from "@/lib/tasks/types";
import { MinutesDocument } from "./minutes-document";
import { MinutesFinal } from "./minutes-final";
import { MinutesStart } from "./minutes-start";
import { MomentPlayer, usePlayer } from "./moment-player";

const CHECK_EVERY_MS = 2500;

export interface MinutesMeeting {
  id: string;
  title: string;
  href: string;
  durationSeconds: number;
}

interface MinutesPageProps {
  meeting: MinutesMeeting;
  /** Null when it can only be played on its own website. */
  recordingUrl: string | null;
  details: MeetingDetails;
  tasks: Task[];
  minutes: Minutes;
  quotes: Quotes;
  voiceSamples: Record<string, VoiceSample>;
  canEdit: boolean;
  /** A final version to show instead of the draft. */
  final: { version: MinutesVersionInfo; record: MinutesRecord; emails: SentEmail[] } | null;
}

/** The MOM of a meeting: first a button to create it, then the document to check and correct, and in the end its final version. */
export function MinutesPage({ recordingUrl, quotes, final, ...content }: MinutesPageProps) {
  return (
    <MomentPlayer meeting={content.meeting} recordingUrl={recordingUrl} quotes={quotes}>
      {final ? <MinutesFinal {...content} {...final} /> : <MinutesContent {...content} />}
    </MomentPlayer>
  );
}

function MinutesContent({ meeting, details, tasks, minutes, voiceSamples, canEdit }: Omit<MinutesPageProps, "recordingUrl" | "quotes" | "final">) {
  const { play } = usePlayer();
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  useRefreshWhenWritten(meeting.id, minutes.isDrafting);

  const shared = { meeting, details, tasks, minutes, canEdit, onEditDetails: () => setIsEditingDetails(true) };

  return (
    <>
      {minutes.draftedAt ? <MinutesDocument {...shared} draftedAt={minutes.draftedAt} /> : <MinutesStart {...shared} />}
      {canEdit && (
        <MeetingDetailsDialog
          isOpen={isEditingDetails}
          onOpenChange={setIsEditingDetails}
          meetingId={meeting.id}
          durationSeconds={meeting.durationSeconds}
          details={details}
          samples={voiceSamples}
          onPlay={play}
          onSaved={() => {}} // The page is loaded again by itself
        />
      )}
    </>
  );
}

/** The AI writes on the server, so this also works after coming back to the page. */
function useRefreshWhenWritten(meetingId: string, isDrafting: boolean): void {
  const router = useRouter();
  useEffect(() => {
    if (!isDrafting) return;
    const timer = setInterval(() => {
      void isDraftRunningAction(meetingId)
        .then((isRunning) => isRunning || router.refresh())
        .catch(() => {}); // Offline for a moment
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [meetingId, isDrafting, router]);
}
