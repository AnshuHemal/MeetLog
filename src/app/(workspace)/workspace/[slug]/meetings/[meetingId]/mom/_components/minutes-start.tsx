"use client";

import { useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { FadeIn } from "@/components/motion/fade-in";
import { Button } from "@/components/ui/button";
import type { MeetingDetails } from "@/lib/meeting-details/types";
import { startDraftAction } from "@/lib/minutes/actions";
import type { Minutes } from "@/lib/minutes/types";
import type { Task } from "@/lib/tasks/types";
import { countUnnamed, MinutesFacts } from "./minutes-facts";
import type { MinutesMeeting } from "./minutes-page";
import { SectionNumber } from "./section-number";
import { SECTIONS } from "./sections";

interface MinutesStartProps {
  meeting: MinutesMeeting;
  details: MeetingDetails;
  tasks: Task[];
  minutes: Minutes;
  canEdit: boolean;
  onEditDetails: () => void;
}

/** Starts a draft and tells about problems. The page then shows by itself that it is being written. */
export function useStartDraft(meetingId: string): [isStarting: boolean, start: () => void] {
  const [isStarting, startTransition] = useTransition();
  const start = () =>
    startTransition(async () => {
      const result = await startDraftAction(meetingId, Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => null);
      if (!result?.success) toast.error(result?.error ?? "This did not work. Please check your connection and try again.");
    });
  return [isStarting, start];
}

/** Before there is a MOM: check the basics, then let the AI write it. */
export function MinutesStart({ meeting, details, tasks, minutes, canEdit, onEditDetails }: MinutesStartProps) {
  const [isStarting, start] = useStartDraft(meeting.id);
  const isWriting = isStarting || minutes.isDrafting;
  const isIncomplete = details.heldAt === null || countUnnamed(details) > 0;
  const willReplaceTasks = tasks.some(({ isFromAi }) => isFromAi);

  return (
    <div className="grid gap-4 p-4 sm:gap-6 sm:p-6">
      <header className="min-w-0">
        <BackToMeeting href={meeting.href} />
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground wrap-anywhere sm:text-2xl">{meeting.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {canEdit ? "The AI reads the whole transcript and writes a draft of the minutes. You check it and correct it." : "Nobody has created a MOM for this meeting yet."}
        </p>
      </header>

      <FadeIn>
        <MinutesFacts details={details} durationSeconds={meeting.durationSeconds} onEdit={canEdit && !isWriting ? onEditDetails : undefined} />
      </FadeIn>

      {canEdit && (
        <FadeIn delay={0.06}>
          <section aria-label="Create the MOM" className="overflow-hidden rounded-2xl border border-border bg-card">
            <ul className="grid gap-5 p-5 sm:p-6 @2xl/page:grid-cols-2 @5xl/page:grid-cols-3">
              {SECTIONS.map(({ place, number, title, about }) => (
                <li key={place} className="flex min-w-0 gap-3">
                  <SectionNumber>{number}</SectionNumber>
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-7 text-foreground">{title}</p>
                    <p className="text-sm text-muted-foreground">{about}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border bg-muted/30 px-5 py-4 sm:px-6">
              <div role="status" className="min-w-0 flex-1 basis-60 space-y-1 text-sm text-muted-foreground">
                {isWriting ? (
                  <p>This usually takes less than a minute. You can leave this page, the writing goes on.</p>
                ) : (
                  <>
                    {minutes.error && <p className="text-destructive">{minutes.error}</p>}
                    {isIncomplete && <p>Enter the date and the names first. Then the AI writes them into the MOM.</p>}
                    {willReplaceTasks && <p>The tasks under Actions are written again. Those that somebody has changed or finished stay.</p>}
                    {!minutes.error && !isIncomplete && !willReplaceTasks && <p>Nothing is sent to anybody. Only your workspace sees the draft.</p>}
                  </>
                )}
              </div>
              <Button onClick={start} disabled={isWriting} className="h-11 px-5 md:h-10">
                {isWriting ? <Loader2 className="animate-spin" /> : <Sparkles />} {isWriting ? "Writing the MOM" : minutes.error ? "Try again" : "Create MOM"}
              </Button>
            </div>
          </section>
        </FadeIn>
      )}
    </div>
  );
}

export function BackToMeeting({ href }: { href: string }) {
  return (
    <Link href={href} className="hidden items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground lg:inline-flex">
      <ArrowLeft className="size-4" /> Back to the meeting
    </Link>
  );
}
