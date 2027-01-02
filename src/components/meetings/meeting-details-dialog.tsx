"use client";

import { useEffect, useId, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { loadKnownPeopleAction, saveMeetingDetailsAction } from "@/lib/meeting-details/actions";
import { formatMeetingTime, fromLocalInput, toLocalInput } from "@/lib/meeting-details/format";
import type { SpeakerMerge } from "@/lib/meeting-details/merge";
import { MAX_MODE_LENGTH, MAX_OTHERS, MODES, type KnownPerson, type MeetingDetails, type VoiceSample } from "@/lib/meeting-details/types";
import type { Task } from "@/lib/tasks/types";
import { pluralize } from "@/lib/utils";
import { HeldAtField } from "./held-at-field";
import { PersonLine, toPerson, type PersonDraft } from "./person-line";
import { toDrafts, toMerges, toSpeakers } from "./speaker-drafts";
import { SpeakerFields } from "./speaker-fields";

interface MeetingDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  meetingId: string;
  durationSeconds: number;
  details: MeetingDetails;
  samples: Record<string, VoiceSample>;
  onPlay: (seconds: number) => void;
  /** With the voices that were put together. Their lines belong to the speaker who stays. */
  onSaved: (details: MeetingDetails, tasks: Task[], merges: SpeakerMerge[]) => void;
}

/** When the meeting was and who was there. A voice can be played to find out whose it is. */
export function MeetingDetailsDialog({ isOpen, onOpenChange, ...form }: MeetingDetailsDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // The keyboard of a phone would cover half of the window right away
          if (!(event.currentTarget instanceof HTMLElement)) return;
          event.preventDefault();
          event.currentTarget.focus();
        }}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-2xl sm:p-6"
      >
        <DialogHeader>
          <DialogTitle>Meeting details</DialogTitle>
          <DialogDescription>Real names also replace &quot;Speaker 1&quot; in the summary, the chapters and the tasks.</DialogDescription>
        </DialogHeader>
        {/* Only there while it is open, so it always starts with what is saved */}
        <DetailsForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function DetailsForm({ meetingId, durationSeconds, details, samples, onPlay, onSaved, onClose }: Omit<MeetingDetailsDialogProps, "isOpen" | "onOpenChange"> & { onClose: () => void }) {
  const id = useId();
  const [heldAt, setHeldAt] = useState(details.heldAt ? toLocalInput(details.heldAt) : "");
  const [mode, setMode] = useState(details.mode ?? "");
  const [speakers, setSpeakers] = useState(() => toDrafts(details.speakers, samples));
  const [others, setOthers] = useState(() => details.others.map(({ name, company }, index) => ({ key: `saved-${index}`, name, company: company ?? "" })));
  const [known, setKnown] = useState<KnownPerson[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isOpen = true;
    void loadKnownPeopleAction(meetingId).then((people) => isOpen && setKnown(people)).catch(() => {});
    return () => {
      isOpen = false;
    };
  }, [meetingId]);

  /** Somebody the workspace already knows brings their company along. */
  function fillIn<T extends PersonDraft>(person: T, changes: Partial<PersonDraft>): T {
    const changed = { ...person, ...changes };
    const company = changes.name !== undefined && !person.company && known.find(({ name }) => name === changes.name)?.company;
    return company ? { ...changed, company } : changed;
  }

  const merges = toMerges(speakers);

  async function save() {
    setIsSaving(true);
    setError(null);
    const result = await saveMeetingDetailsAction(meetingId, {
      heldAt: fromLocalInput(heldAt),
      mode,
      speakers: toSpeakers(speakers),
      others: others.map(toPerson),
      merges,
    }).catch(() => null);
    setIsSaving(false);
    if (!result?.success) return setError(result?.error ?? "This could not be saved. Please check your connection and try again.");
    onSaved(result.details, result.tasks, merges);
    onClose();
  }

  const start = fromLocalInput(heldAt);
  const companies = [...new Set(known.flatMap(({ company }) => company ?? []))];
  const lists = { people: `${id}-people`, companies: `${id}-companies` };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!isSaving) void save();
      }}
      className="min-w-0 space-y-6"
    >
      <datalist id={lists.people}>{known.map(({ name, isMember }) => <option key={name} value={name} label={isMember ? "Member of this workspace" : undefined} />)}</datalist>
      <datalist id={lists.companies}>{companies.map((company) => <option key={company} value={company} />)}</datalist>

      <HeldAtField
        id={`${id}-start`}
        label="Start of the meeting"
        value={heldAt}
        onChange={setHeldAt}
        hint={start && durationSeconds >= 60 ? `With the length of the recording: ${formatMeetingTime(start, durationSeconds)}` : undefined}
      />

      <div className="space-y-2">
        <label htmlFor={`${id}-mode`} className="block text-sm font-medium text-foreground">How you met</label>
        <Input id={`${id}-mode`} value={mode} list={`${id}-modes`} maxLength={MAX_MODE_LENGTH} autoComplete="off" placeholder="Phone, online call, in person" onChange={(event) => setMode(event.target.value)} className="h-11 text-base md:h-9 md:text-sm" />
        <datalist id={`${id}-modes`}>{MODES.map((name) => <option key={name} value={name} />)}</datalist>
      </div>

      {speakers.length > 0 && <SpeakerFields meetingId={meetingId} drafts={speakers} onChange={setSpeakers} fillIn={fillIn} samples={samples} lists={lists} onPlay={onPlay} />}

      <fieldset className="min-w-0 space-y-3">
        <legend className="text-sm font-semibold text-foreground">Also there, without speaking</legend>
        {others.map((person, index) => (
          <PersonLine
            key={person.key}
            person={person}
            label={`Person ${index + 1}`}
            placeholder="Name"
            lists={lists}
            autoFocus={person.key.startsWith("new")}
            onChange={(changes) => setOthers((all) => all.map((other) => (other.key === person.key ? fillIn(other, changes) : other)))}
            after={
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${person.name || "this person"}`} onClick={() => setOthers((all) => all.filter(({ key }) => key !== person.key))} className="size-11 text-muted-foreground md:size-9">
                <X className="size-4" />
              </Button>
            }
          />
        ))}
        {others.length < MAX_OTHERS && (
          <Button type="button" variant="outline" size="sm" onClick={() => setOthers((all) => [...all, { key: `new-${crypto.randomUUID()}`, name: "", company: "" }])} className="h-10 md:h-8">
            <Plus /> Add person
          </Button>
        )}
      </fieldset>

      {merges.length > 0 && <p className="text-sm text-muted-foreground">After saving, {pluralize(merges.length, "voice")} that you put together cannot be separated again.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} className="h-10 md:h-9">Cancel</Button>
        <Button type="submit" disabled={isSaving} className="h-10 md:h-9">
          {isSaving && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogFooter>
    </form>
  );
}
