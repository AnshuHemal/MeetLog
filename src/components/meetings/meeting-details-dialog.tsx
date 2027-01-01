"use client";

import { useEffect, useId, useState } from "react";
import { Loader2, Play, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { loadKnownPeopleAction, saveMeetingDetailsAction } from "@/lib/meeting-details/actions";
import { formatMeetingTime, fromLocalInput, toLocalInput } from "@/lib/meeting-details/format";
import { MAX_MODE_LENGTH, MAX_OTHERS, MAX_PERSON_LENGTH, MODES, type MeetingDetails, type Person } from "@/lib/meeting-details/types";
import { isDefaultSpeakerName } from "@/lib/speaker-id";
import type { Task } from "@/lib/tasks/types";
import { HeldAtField } from "./held-at-field";

/** A moment at which somebody can be heard well. */
export interface VoiceSample {
  seconds: number;
  text: string;
}

interface MeetingDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  meetingId: string;
  durationSeconds: number;
  details: MeetingDetails;
  samples: Record<string, VoiceSample>;
  onPlay: (seconds: number) => void;
  onSaved: (details: MeetingDetails, tasks: Task[]) => void;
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

interface Line {
  key: string;
  name: string;
  company: string;
}

const toLine = (person: Person, key: string): Line => ({ key, name: person.name, company: person.company ?? "" });
const toPerson = ({ name, company }: Line): Person => ({ name, company: company || null });

function DetailsForm({ meetingId, durationSeconds, details, samples, onPlay, onSaved, onClose }: Omit<MeetingDetailsDialogProps, "isOpen" | "onOpenChange"> & { onClose: () => void }) {
  const id = useId();
  const [heldAt, setHeldAt] = useState(details.heldAt ? toLocalInput(details.heldAt) : "");
  const [mode, setMode] = useState(details.mode ?? "");
  const [speakers, setSpeakers] = useState(() =>
    details.speakers.map((speaker) => ({ ...toLine(speaker, speaker.speakerId), name: isDefaultSpeakerName(speaker.name) ? "" : speaker.name, oldName: speaker.name })),
  );
  const [others, setOthers] = useState(() => details.others.map((person, index) => toLine(person, `saved-${index}`)));
  const [known, setKnown] = useState<Person[]>([]);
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
  function change<T extends Line>(line: T, changes: Partial<Line>): T {
    const changed = { ...line, ...changes };
    const company = changes.name !== undefined && !line.company && known.find(({ name }) => name === changes.name)?.company;
    return company ? { ...changed, company } : changed;
  }

  async function save() {
    setIsSaving(true);
    setError(null);
    const result = await saveMeetingDetailsAction(meetingId, {
      heldAt: fromLocalInput(heldAt),
      mode,
      speakers: speakers.map((speaker) => ({ ...toPerson(speaker), speakerId: speaker.key })),
      others: others.map(toPerson),
    }).catch(() => null);
    setIsSaving(false);
    if (!result?.success) return setError(result?.error ?? "This could not be saved. Please check your connection and try again.");
    onSaved(result.details, result.tasks);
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
      <datalist id={lists.people}>{known.map(({ name }) => <option key={name} value={name} />)}</datalist>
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

      {speakers.length > 0 && (
        <fieldset className="min-w-0 space-y-3">
          <legend className="text-sm font-semibold text-foreground">Who spoke</legend>
          {speakers.map((speaker) => {
            const sample = samples[speaker.key];
            return (
              <PersonLine
                key={speaker.key}
                line={speaker}
                label={speaker.oldName}
                placeholder={`${speaker.oldName}: who is this?`}
                lists={lists}
                note={sample && `“${sample.text}”`}
                onChange={(changes) => setSpeakers((all) => all.map((other) => (other.key === speaker.key ? change(other, changes) : other)))}
                before={
                  <Button type="button" variant="outline" size="icon" aria-label={`Play the voice of ${speaker.name || speaker.oldName}`} title="Play this voice" disabled={!sample} onClick={() => onPlay(sample.seconds)} className="size-11 rounded-full md:size-9">
                    <Play className="size-3.5 fill-current" />
                  </Button>
                }
              />
            );
          })}
        </fieldset>
      )}

      <fieldset className="min-w-0 space-y-3">
        <legend className="text-sm font-semibold text-foreground">Also there, without speaking</legend>
        {others.map((person, index) => (
          <PersonLine
            key={person.key}
            line={person}
            label={`Person ${index + 1}`}
            placeholder="Name"
            lists={lists}
            autoFocus={person.key.startsWith("new")}
            onChange={(changes) => setOthers((all) => all.map((other) => (other.key === person.key ? change(other, changes) : other)))}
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

interface PersonLineProps {
  line: Line;
  /** For screen readers, which do not see the placeholder of a filled field. */
  label: string;
  placeholder: string;
  lists: { people: string; companies: string };
  note?: string;
  autoFocus?: boolean;
  onChange: (changes: Partial<Line>) => void;
  before?: React.ReactNode;
  after?: React.ReactNode;
}

/** Name and company of one person. On phones, one below the other. */
function PersonLine({ line, label, placeholder, lists, note, autoFocus, onChange, before, after }: PersonLineProps) {
  const field = "h-11 text-base md:h-9 md:text-sm";
  return (
    <div className="flex items-start gap-2.5">
      {before}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Input aria-label={`${label}: name`} value={line.name} placeholder={placeholder} list={lists.people} maxLength={MAX_PERSON_LENGTH} autoComplete="off" autoFocus={autoFocus} onChange={(event) => onChange({ name: event.target.value })} className={field} />
          <Input aria-label={`${label}: company`} value={line.company} placeholder="Company (optional)" list={lists.companies} maxLength={MAX_PERSON_LENGTH} autoComplete="off" onChange={(event) => onChange({ company: event.target.value })} className={field} />
        </div>
        {note && <p className="truncate text-xs text-muted-foreground">{note}</p>}
      </div>
      {after}
    </div>
  );
}
