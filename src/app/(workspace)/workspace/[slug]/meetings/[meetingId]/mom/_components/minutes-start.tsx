"use client";

import { Check, Loader2, Sparkles } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { Button } from "@/components/ui/button";
import type { MeetingDetails } from "@/lib/meeting-details/types";
import { toFacts } from "@/lib/minutes/record";
import type { Minutes } from "@/lib/minutes/types";
import type { Task } from "@/lib/tasks/types";
import { MinutesFacts } from "./minutes-facts";
import { MinutesHeader } from "./minutes-header";
import type { MinutesMeeting } from "./minutes-page";
import { useStartDraft } from "./use-start-draft";
import { SECTIONS } from "@/lib/minutes/sections";

interface MinutesStartProps {
  meeting: MinutesMeeting;
  details: MeetingDetails;
  tasks: Task[];
  minutes: Minutes;
  canEdit: boolean;
  onEditDetails: () => void;
}

/** Before there is a MOM: check the basics, then let the AI write it. */
export function MinutesStart({ meeting, details, tasks, minutes, canEdit, onEditDetails }: MinutesStartProps) {
  const [isStarting, start] = useStartDraft(meeting.id);
  const isWriting = isStarting || minutes.isDrafting;
  const facts = toFacts(details, meeting.durationSeconds);
  const isIncomplete = facts.heldAt === null || facts.unnamed > 0;
  const willReplaceTasks = tasks.some(({ isFromAi }) => isFromAi);

  return (
    <div className="grid gap-4 p-4 sm:gap-6 sm:p-6">
      <MinutesHeader title={meeting.title} meetingHref={meeting.href}>
        {canEdit ? "The AI reads the whole transcript and writes a draft of the minutes. You check it and correct it." : "Nobody has created a MOM for this meeting yet."}
      </MinutesHeader>

      <FadeIn>
        <MinutesFacts facts={facts} onEdit={canEdit && !isWriting ? onEditDetails : undefined} />
      </FadeIn>

      {canEdit && (
        <FadeIn delay={0.06}>
          <section aria-label="Create the MOM" className="overflow-hidden rounded-2xl border border-border bg-card">
            <ul className="grid gap-5 p-5 sm:p-6 @2xl/page:grid-cols-2 @5xl/page:grid-cols-3">
              {SECTIONS.filter(({ place }) => place !== "NOTE").map(({ place, title, about }) => (
                <li key={place} className="flex min-w-0 gap-3">
                  <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Check className="size-4" /></span>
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
                    {willReplaceTasks && <p>The tasks under Action points are written again. Those that somebody has changed or finished stay.</p>}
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
