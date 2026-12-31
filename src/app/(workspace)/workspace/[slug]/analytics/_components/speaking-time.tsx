"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, PencilLine } from "lucide-react";
import type { AnalyticsSummary, MeetingSpeakers } from "@/lib/analytics/summary";
import { cn } from "@/lib/utils";
import { formatHours, QUIET_COLOR } from "./format";
import { RankedBars } from "./ranked-bars";
import { Segments } from "@/components/shared/segments";

const SHOWN_MEETINGS = 6;

const VIEWS = [
  { value: "people", label: "People" },
  { value: "meetings", label: "Meetings" },
] as const;

interface SpeakingTimeProps {
  summary: Pick<AnalyticsSummary, "people" | "unnamedShare" | "meetingSpeakers">;
  workspaceSlug: string;
  canEdit: boolean;
}

/**
 * Who speaks how much. People are only added up across meetings under their real name, because
 * "Speaker 1" is somebody else in every meeting.
 */
export function SpeakingTime({ summary: { people, unnamedShare, meetingSpeakers }, workspaceSlug, canEdit }: SpeakingTimeProps) {
  const [chosenView, setView] = useState<(typeof VIEWS)[number]["value"]>("people");
  const view = people.length > 0 ? chosenView : "meetings";

  return (
    <div className="space-y-5">
      {people.length > 0 && <Segments label="Speaking time by" options={VIEWS} value={view} onChange={setView} size="sm" />}

      {view === "people" ? (
        <RankedBars
          items={people.map(({ name, seconds, meetings }) => ({
            key: name,
            label: name,
            detail: `${meetings} ${meetings === 1 ? "meeting" : "meetings"}`,
            value: seconds,
            valueLabel: formatHours(seconds),
          }))}
        />
      ) : (
        <ul className="-mt-3 grid items-start @2xl/card:grid-cols-2 @2xl/card:gap-x-12">
          {meetingSpeakers.slice(0, SHOWN_MEETINGS).map((meeting) => (
            <MeetingRow key={meeting.id} meeting={meeting} workspaceSlug={workspaceSlug} />
          ))}
        </ul>
      )}

      {unnamedShare > 0 && (
        <p className="flex gap-2.5 rounded-xl bg-muted/60 px-3 py-2.5 text-xs leading-5 text-muted-foreground">
          <PencilLine className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {people.length > 0
              ? `${formatShare(unnamedShare)} of the speaking time belongs to speakers without a name. `
              : "To compare people across meetings, the speakers need names. "}
            {canEdit && "Open a meeting and tap a speaker to name them."}
          </span>
        </p>
      )}
    </div>
  );
}

const formatShare = (share: number) => (share > 0 && share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`);

/** One bar for the whole meeting. The person who spoke most stands out; the others are one tap away. */
function MeetingRow({ meeting: { id, title, at, speakers }, workspaceSlug }: { meeting: MeetingSpeakers; workspaceSlug: string }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <li className="min-w-0 border-b border-border py-3.5">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="group block w-full text-left">
        <span className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate font-medium text-foreground">{title}</span>
          <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            {speakers.length} {speakers.length === 1 ? "speaker" : "speakers"}
            <ChevronDown className={cn("size-3.5 transition-transform duration-200", isOpen && "rotate-180")} />
          </span>
        </span>
        <span aria-hidden className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {speakers.map(({ name, share }, index) => (
            <span
              key={name}
              style={{ flexGrow: share }}
              className={cn("min-w-0.5 basis-0", index === 0 ? "bg-primary" : QUIET_COLOR)}
            />
          ))}
        </span>
        <span className="mt-1.5 block truncate text-xs text-muted-foreground">
          {speakers.length === 1 ? "Only" : "Most:"} {speakers[0].name}
          {speakers.length > 1 && `, ${formatShare(speakers[0].share)}`}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
            className="overflow-hidden"
          >
            <table className="mt-3 w-full text-sm">
              <thead className="sr-only">
                <tr><th>Speaker</th><th>Time</th><th>Share</th></tr>
              </thead>
              <tbody>
                {speakers.map(({ name, seconds, share }) => (
                  <tr key={name}>
                    <td className="max-w-0 truncate py-1 text-foreground">{name}</td>
                    <td className="w-20 py-1 text-right tabular-nums text-muted-foreground">{formatHours(seconds)}</td>
                    <td className="w-14 py-1 text-right font-medium tabular-nums text-foreground">{formatShare(share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Link href={`/workspace/${workspaceSlug}/meetings/${id}`} className="mt-2 inline-flex min-h-9 items-center text-xs font-medium text-primary underline-offset-4 hover:underline">
              Open meeting from {at.toLocaleDateString(undefined, { day: "numeric", month: "long" })}
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
